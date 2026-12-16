import React, { useEffect, useState, useMemo, useCallback } from "react";
import {
  compressImageFileToDataUrl,
  MAX_AD_IMAGES,
  type AdFormPayload,
} from "../firebase/promoStore";
import {
  fetchAdminAuthStatus,
  setupInitialAdmin,
  loginAdminWithPassword,
  logoutAdminSession,
  changeAdminCredentials,
  fetchAdminAdsAndSettings,
  createAdminAdApi,
  updateAdminAdApi,
  deleteAdminAdApi,
  importDefaultAdsApi,
  saveAdminSettingsApi,
  fetchAdminHistoryApi,
  deleteAdminHistoryApi,
  subscribePromoSyncStream,
  setInMemoryAdminSession,
  type AdminAuthStatus,
} from "../api/adminApi";
import type {
  AdSettingsDoc,
  LagunaServiceAd,
  LagunaServiceCategory,
  PlayerHistoryEntry,
} from "../types/laguna";
import { ProductPhotoSlider } from "./ProductPhotoSlider";

type AdminTab = "ads" | "history" | "settings" | "account";

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  seedAds: LagunaServiceAd[];
  seedSettings: AdSettingsDoc;
}

const CATEGORY_LABELS: Record<LagunaServiceCategory, string> = {
  vpn: "VPN Remote",
  monitoring: "Monitor Jaringan",
  setting: "Jasa Setting",
  promo: "Promo Lainnya",
};

const SOURCE_LABELS: Record<string, string> = {
  name_step: "Input Nama",
  insert_coin: "Buat & Main Game",
  classics: "Play Classics",
};

const EMPTY_AD_FORM: AdFormPayload = {
  category: "promo",
  title: "",
  subtitle: "",
  description: "",
  priceLabel: "",
  warrantyNote: "",
  highlights: [],
  imageUrls: [],
  whatsappText: "",
  featured: false,
  active: true,
  sortOrder: 40,
};

function formatTimestamp(ms: number): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({
  isOpen,
  onClose,
  seedAds,
  seedSettings,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Login & first-run setup fields
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [setupConfirmPassword, setSetupConfirmPassword] = useState("");
  const [showLoginPass, setShowLoginPass] = useState(false);

  // Change username & password fields (Akun Admin tab)
  const [currentPassword, setCurrentPassword] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showAccountPass, setShowAccountPass] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>("ads");

  // Live synced data
  const [ads, setAds] = useState<LagunaServiceAd[]>([]);
  const [history, setHistory] = useState<PlayerHistoryEntry[]>([]);
  const [settingsForm, setSettingsForm] = useState<AdSettingsDoc>(seedSettings);

  // Ad Editor state
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [showAdForm, setShowAdForm] = useState(false);
  const [adForm, setAdForm] = useState<AdFormPayload>(EMPTY_AD_FORM);
  const [highlightsText, setHighlightsText] = useState("");
  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const [newHeroPhotoUrl, setNewHeroPhotoUrl] = useState("");

  // History filters
  const [historySearch, setHistorySearch] = useState("");
  const [historyGenre, setHistoryGenre] = useState("all");

  // Operation feedback
  const [saving, setSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  const handleSessionExpiry = useCallback((err: any) => {
    if (err?.status === 401) {
      setInMemoryAdminSession(null, null);
      setAdminUsername(null);
      setAuthError("Sesi berakhir atau kredensial diubah. Silakan login kembali.");
      return true;
    }
    return false;
  }, []);

  const refreshAdminData = useCallback(async () => {
    try {
      const [promoData, historyRows] = await Promise.all([
        fetchAdminAdsAndSettings(),
        fetchAdminHistoryApi(),
      ]);
      setAds(promoData.ads || []);
      if (promoData.settings) setSettingsForm(promoData.settings);
      setHistory(historyRows);
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal memuat data dashboard admin.");
      }
    }
  }, [handleSessionExpiry]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setAuthReady(false);
    setAuthError(null);
    void fetchAdminAuthStatus()
      .then((status) => {
        if (!active) return;
        setAuthStatus(status);
        if (status.authenticated && status.username) {
          setAdminUsername(status.username);
          setNewUsername(status.username);
        } else {
          setAdminUsername(null);
        }
        setAuthReady(true);
      })
      .catch((err: any) => {
        if (!active) return;
        setAuthError(err?.message || "Gagal menghubungi server autentikasi.");
        setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !authReady || !adminUsername) return;
    void refreshAdminData();

    const unsub = subscribePromoSyncStream({
      onPromoUpdate: () => {
        void fetchAdminAdsAndSettings()
          .then((promoData) => {
            setAds(promoData.ads || []);
            if (promoData.settings) setSettingsForm(promoData.settings);
          })
          .catch(() => {});
      },
      onHistoryPing: () => {
        void fetchAdminHistoryApi()
          .then((rows) => setHistory(rows))
          .catch(() => {});
      },
    });
    return unsub;
  }, [isOpen, authReady, adminUsername, refreshAdminData]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const showSuccess = (msg: string) => {
    setErrorNotice(null);
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (loginPassword !== setupConfirmPassword) {
      setAuthError("Konfirmasi password tidak cocok.");
      return;
    }
    setAuthBusy(true);
    try {
      const session = await setupInitialAdmin(loginUsername.trim(), loginPassword);
      setAdminUsername(session.username);
      setNewUsername(session.username);
      setAuthStatus({
        configured: true,
        hasEnvOverride: false,
        hasEnvUsernameOverride: false,
        authenticated: true,
        username: session.username,
      });
      setLoginPassword("");
      setSetupConfirmPassword("");
      showSuccess(`Akun admin "${session.username}" berhasil dibuat & aktif.`);
    } catch (err: any) {
      setAuthError(err?.message || "Gagal membuat akun admin.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const session = await loginAdminWithPassword(
        loginUsername.trim(),
        loginPassword
      );
      setAdminUsername(session.username);
      setNewUsername(session.username);
      setLoginPassword("");
      setAuthStatus((prev) =>
        prev
          ? { ...prev, configured: true, authenticated: true, username: session.username }
          : {
              configured: true,
              hasEnvOverride: false,
              hasEnvUsernameOverride: false,
              authenticated: true,
              username: session.username,
            }
      );
    } catch (err: any) {
      setAuthError(err?.message || "Username atau password salah.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logoutAdminSession();
    setAdminUsername(null);
    setLoginPassword("");
    setStatusNotice(null);
    setErrorNotice(null);
    setAuthStatus((prev) =>
      prev ? { ...prev, authenticated: false, username: null } : prev
    );
  };

  const handleChangeCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorNotice(null);
    if (newPassword && newPassword !== confirmNewPassword) {
      setErrorNotice("Konfirmasi password baru tidak cocok.");
      return;
    }
    setSaving(true);
    try {
      const res = await changeAdminCredentials({
        currentPassword,
        newUsername: newUsername.trim(),
        newPassword,
      });
      setAdminUsername(res.username);
      setNewUsername(res.username);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      showSuccess(
        `Username & password berhasil diperbarui (akun aktif: ${res.username}).`
      );
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal memperbarui kredensial admin.");
      }
    } finally {
      setSaving(false);
    }
  };

  const openNewAdForm = () => {
    setEditingAdId(null);
    setAdForm({
      ...EMPTY_AD_FORM,
      sortOrder: (ads.length + 1) * 10,
    });
    setHighlightsText("");
    setNewPhotoUrl("");
    setShowAdForm(true);
    setErrorNotice(null);
  };

  const openEditAdForm = (ad: LagunaServiceAd) => {
    setEditingAdId(ad.id);
    const photos = ad.imageUrls?.length
      ? ad.imageUrls
      : ad.imageUrl
      ? [ad.imageUrl]
      : [];
    setAdForm({
      category: ad.category,
      title: ad.title,
      subtitle: ad.subtitle,
      description: ad.description,
      priceLabel: ad.priceLabel,
      warrantyNote: ad.warrantyNote || "",
      highlights: ad.highlights || [],
      imageUrls: photos,
      whatsappText: ad.whatsappText || "",
      featured: Boolean(ad.featured),
      active: ad.active !== false,
      sortOrder: typeof ad.sortOrder === "number" ? ad.sortOrder : 10,
    });
    setHighlightsText((ad.highlights || []).join("\n"));
    setNewPhotoUrl("");
    setShowAdForm(true);
    setErrorNotice(null);
  };

  const handleAddPhotoUrl = () => {
    const trimmed = newPhotoUrl.trim();
    if (!trimmed) return;
    if (
      !trimmed.startsWith("https://") &&
      !trimmed.startsWith("http://") &&
      !trimmed.startsWith("/api/laguna-image?")
    ) {
      setErrorNotice("URL foto harus dimulai dengan https://");
      return;
    }
    if (adForm.imageUrls.length >= MAX_AD_IMAGES) {
      setErrorNotice(`Maksimal ${MAX_AD_IMAGES} foto produk per iklan.`);
      return;
    }
    setAdForm((prev) => ({
      ...prev,
      imageUrls: [...prev.imageUrls, trimmed],
    }));
    setNewPhotoUrl("");
    setErrorNotice(null);
  };

  const handleUploadProductFiles = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_AD_IMAGES - adForm.imageUrls.length;
    if (remaining <= 0) {
      setErrorNotice(`Maksimal ${MAX_AD_IMAGES} foto produk per iklan.`);
      return;
    }

    setSaving(true);
    setErrorNotice(null);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, remaining)) {
        const dataUrl = await compressImageFileToDataUrl(file);
        uploaded.push(dataUrl);
      }
      setAdForm((prev) => ({
        ...prev,
        imageUrls: [...prev.imageUrls, ...uploaded].slice(0, MAX_AD_IMAGES),
      }));
      showSuccess(`${uploaded.length} foto produk ditambahkan (siap slide otomatis).`);
    } catch (err: any) {
      setErrorNotice(err?.message || "Gagal memproses file foto.");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadHeroFiles = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_AD_IMAGES - settingsForm.heroImageUrls.length;
    if (remaining <= 0) {
      setErrorNotice(`Maksimal ${MAX_AD_IMAGES} foto banner utama.`);
      return;
    }

    setSaving(true);
    setErrorNotice(null);
    try {
      const uploaded: string[] = [];
      for (const file of files.slice(0, remaining)) {
        const dataUrl = await compressImageFileToDataUrl(file);
        uploaded.push(dataUrl);
      }
      setSettingsForm((prev) => ({
        ...prev,
        heroImageUrls: [...prev.heroImageUrls, ...uploaded].slice(0, MAX_AD_IMAGES),
      }));
      showSuccess(`${uploaded.length} foto banner ditambahkan.`);
    } catch (err: any) {
      setErrorNotice(err?.message || "Gagal memproses file foto banner.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddHeroPhotoUrl = () => {
    const trimmed = newHeroPhotoUrl.trim();
    if (!trimmed) return;
    if (
      !trimmed.startsWith("https://") &&
      !trimmed.startsWith("http://") &&
      !trimmed.startsWith("/api/laguna-image?")
    ) {
      setErrorNotice("URL foto banner harus dimulai dengan https://");
      return;
    }
    if (settingsForm.heroImageUrls.length >= MAX_AD_IMAGES) {
      setErrorNotice(`Maksimal ${MAX_AD_IMAGES} foto banner utama.`);
      return;
    }
    setSettingsForm((prev) => ({
      ...prev,
      heroImageUrls: [...prev.heroImageUrls, trimmed],
    }));
    setNewHeroPhotoUrl("");
    setErrorNotice(null);
  };

  const moveAdPhoto = (idx: number, dir: -1 | 1) => {
    setAdForm((prev) => {
      const next = [...prev.imageUrls];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, imageUrls: next };
    });
  };

  const removeAdPhoto = (idx: number) => {
    setAdForm((prev) => ({
      ...prev,
      imageUrls: prev.imageUrls.filter((_, i) => i !== idx),
    }));
  };

  const handleSaveAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUsername) return;
    setSaving(true);
    setErrorNotice(null);
    try {
      const highlights = highlightsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const payload: AdFormPayload = {
        ...adForm,
        highlights,
        whatsappText:
          adForm.whatsappText.trim() ||
          `Halo ${settingsForm.brandName}, saya tertarik dengan layanan ${adForm.title.trim()}.`,
      };

      if (editingAdId) {
        const res = await updateAdminAdApi(editingAdId, payload);
        setAds(res.ads);
        showSuccess("Iklan diperbarui & langsung tersinkronisasi ke semua perangkat.");
      } else {
        const res = await createAdminAdApi(payload);
        setAds(res.ads);
        showSuccess("Iklan baru ditambahkan & langsung tayang di semua perangkat.");
      }
      setShowAdForm(false);
      setEditingAdId(null);
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal menyimpan iklan.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAdActive = async (ad: LagunaServiceAd) => {
    setSaving(true);
    setErrorNotice(null);
    try {
      const res = await updateAdminAdApi(ad.id, {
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
        active: !(ad.active !== false),
        sortOrder: ad.sortOrder ?? 10,
      });
      setAds(res.ads);
      showSuccess(
        ad.active !== false
          ? `"${ad.title}" disembunyikan (Draft).`
          : `"${ad.title}" diaktifkan kembali.`
      );
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal mengubah status iklan.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAd = async (ad: LagunaServiceAd) => {
    setSaving(true);
    setErrorNotice(null);
    try {
      const res = await deleteAdminAdApi(ad.id);
      setAds(res.ads);
      if (editingAdId === ad.id) {
        setShowAdForm(false);
        setEditingAdId(null);
      }
      showSuccess(`Iklan "${ad.title}" dihapus dari semua perangkat.`);
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal menghapus iklan.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleImportDefaults = async () => {
    if (!adminUsername) return;
    setSaving(true);
    setErrorNotice(null);
    try {
      const res = await importDefaultAdsApi(seedAds, seedSettings);
      setAds(res.ads);
      if (res.settings) setSettingsForm(res.settings);
      showSuccess("3 iklan awal Laguna berhasil diimpor & disinkronkan.");
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal mengimpor iklan awal.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUsername) return;
    setSaving(true);
    setErrorNotice(null);
    try {
      const res = await saveAdminSettingsApi(settingsForm);
      if (res.settings) setSettingsForm(res.settings);
      showSuccess("Pengaturan banner & kontak tersimpan ke semua perangkat.");
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal menyimpan pengaturan.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHistory = async (id: string) => {
    setSaving(true);
    try {
      const next = await deleteAdminHistoryApi(id);
      setHistory(next);
      showSuccess("Entri riwayat nama dihapus.");
    } catch (err: any) {
      if (!handleSessionExpiry(err)) {
        setErrorNotice(err?.message || "Gagal menghapus entri.");
      }
    } finally {
      setSaving(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return history.filter((entry) => {
      if (historyGenre !== "all" && entry.genre !== historyGenre) return false;
      if (!q) return true;
      return (
        entry.playerName.toLowerCase().includes(q) ||
        entry.hero.toLowerCase().includes(q) ||
        entry.gameTitle.toLowerCase().includes(q)
      );
    });
  }, [history, historySearch, historyGenre]);

  const uniquePlayerCount = useMemo(() => {
    return new Set(history.map((h) => h.playerName.trim().toLowerCase())).size;
  }, [history]);

  const totalPhotosCount = useMemo(() => {
    return ads.reduce(
      (sum, ad) => sum + (ad.imageUrls?.length || (ad.imageUrl ? 1 : 0)),
      0
    );
  }, [ads]);

  const handleExportHistoryCsv = () => {
    const header = ["Waktu", "Nama Pemain", "Genre", "Hero", "Vibe", "Judul Game", "Sumber"];
    const rows = filteredHistory.map((h) => [
      new Date(h.createdAtMs).toISOString(),
      h.playerName,
      h.genre,
      h.hero,
      h.vibe,
      h.gameTitle,
      SOURCE_LABELS[h.source] || h.source,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v || "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `riwayat-pemain-playglow-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div
      className="admin-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-dashboard-title"
    >
      <div className="admin-shell">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <span className="admin-brand">playglow</span>
            <span className="admin-sep" aria-hidden="true">/</span>
            <h2 id="admin-dashboard-title" className="admin-title">
              Dashboard Admin
            </h2>
          </div>

          <div className="admin-topbar-right">
            {adminUsername && (
              <span className="admin-user-email">@{adminUsername}</span>
            )}
            {adminUsername && (
              <button
                type="button"
                className="admin-btn-subtle"
                onClick={handleSignOut}
              >
                Keluar
              </button>
            )}
            <button
              type="button"
              className="admin-btn-subtle"
              onClick={onClose}
            >
              Tutup &times;
            </button>
          </div>
        </header>

        {!authReady ? (
          <div className="admin-auth-gate">
            <p className="admin-muted">Memeriksa sesi login admin…</p>
          </div>
        ) : !adminUsername && authStatus && !authStatus.configured ? (
          <div className="admin-auth-gate">
            <form className="admin-auth-card" onSubmit={handleSetupAdmin}>
              <p className="laguna-kicker">
                <span>Pengaturan Awal</span>
                <span aria-hidden="true">&middot;</span>
                <span>Akun Admin</span>
              </p>
              <h3>Buat Akun Admin Pertama</h3>
              <p className="admin-muted">
                Tentukan username dan password admin Anda. Kredensial ini dapat
                diubah kapan saja dari menu <strong>Akun Admin</strong> setelah
                masuk.
              </p>
              {authError && (
                <p className="admin-alert is-error" role="alert">
                  {authError}
                </p>
              )}
              <div className="admin-auth-form">
                <label className="admin-field">
                  <span>Username Admin *</span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="Contoh: admin"
                  />
                </label>

                <label className="admin-field">
                  <span>Password * (minimal 6 karakter)</span>
                  <div className="admin-password-wrap">
                    <input
                      type={showLoginPass ? "text" : "password"}
                      required
                      minLength={6}
                      maxLength={128}
                      autoComplete="new-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Masukkan password kuat"
                    />
                    <button
                      type="button"
                      className="admin-pass-toggle"
                      onClick={() => setShowLoginPass((v) => !v)}
                    >
                      {showLoginPass ? "Sembunyi" : "Lihat"}
                    </button>
                  </div>
                </label>

                <label className="admin-field">
                  <span>Konfirmasi Password *</span>
                  <input
                    type={showLoginPass ? "text" : "password"}
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={setupConfirmPassword}
                    onChange={(e) => setSetupConfirmPassword(e.target.value)}
                    placeholder="Ulangi password"
                  />
                </label>

                <button
                  type="submit"
                  className="pill primary"
                  disabled={authBusy}
                >
                  {authBusy ? "Menyimpan Akun…" : "Simpan & Masuk Dashboard →"}
                </button>
              </div>
            </form>
          </div>
        ) : !adminUsername ? (
          <div className="admin-auth-gate">
            <form className="admin-auth-card" onSubmit={handlePasswordSignIn}>
              <p className="laguna-kicker">
                <span>Akses Terbatas</span>
                <span aria-hidden="true">&middot;</span>
                <span>Login Admin</span>
              </p>
              <h3>Masuk sebagai Admin</h3>
              <p className="admin-muted">
                Masukkan username dan password admin untuk mengelola iklan, foto
                produk slide otomatis, dan riwayat nama pemain.
              </p>
              {authError && (
                <p className="admin-alert is-error" role="alert">
                  {authError}
                </p>
              )}
              <div className="admin-auth-form">
                <label className="admin-field">
                  <span>Username *</span>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="Username admin"
                  />
                </label>

                <label className="admin-field">
                  <span>Password *</span>
                  <div className="admin-password-wrap">
                    <input
                      type={showLoginPass ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Password admin"
                    />
                    <button
                      type="button"
                      className="admin-pass-toggle"
                      onClick={() => setShowLoginPass((v) => !v)}
                    >
                      {showLoginPass ? "Sembunyi" : "Lihat"}
                    </button>
                  </div>
                </label>

                <button
                  type="submit"
                  className="pill primary"
                  disabled={authBusy}
                >
                  {authBusy ? "Memeriksa…" : "Masuk ke Dashboard →"}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="admin-workspace">
            {/* Navigation Sidebar */}
            <nav className="admin-sidebar" aria-label="Menu Admin">
              <button
                type="button"
                className={`admin-nav-btn${activeTab === "ads" ? " is-active" : ""}`}
                onClick={() => setActiveTab("ads")}
              >
                <span>Kelola Iklan</span>
                <span className="admin-nav-count">{ads.length}</span>
              </button>
              <button
                type="button"
                className={`admin-nav-btn${activeTab === "history" ? " is-active" : ""}`}
                onClick={() => setActiveTab("history")}
              >
                <span>Riwayat Nama Pemain</span>
                <span className="admin-nav-count">{history.length}</span>
              </button>
              <button
                type="button"
                className={`admin-nav-btn${activeTab === "settings" ? " is-active" : ""}`}
                onClick={() => setActiveTab("settings")}
              >
                <span>Banner &amp; Kontak</span>
              </button>
              <button
                type="button"
                className={`admin-nav-btn${activeTab === "account" ? " is-active" : ""}`}
                onClick={() => setActiveTab("account")}
              >
                <span>Akun Admin</span>
              </button>
            </nav>

            {/* Main Content Panel */}
            <div className="admin-content">
              {statusNotice && (
                <div className="admin-alert is-success" role="status">
                  {statusNotice}
                </div>
              )}
              {errorNotice && (
                <div className="admin-alert is-error" role="alert">
                  {errorNotice}
                </div>
              )}

              {/* TAB 1: ADS MANAGER */}
              {activeTab === "ads" && (
                <div className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h3 className="admin-section-title">Kelola Iklan &amp; Foto Slide</h3>
                      <p className="admin-muted">
                        Setiap perubahan langsung tersinkronisasi real-time ke semua perangkat.
                      </p>
                    </div>
                    <div className="admin-panel-actions">
                      {ads.length === 0 && (
                        <button
                          type="button"
                          className="admin-btn-subtle"
                          disabled={saving}
                          onClick={handleImportDefaults}
                        >
                          Impor 3 Iklan Awal
                        </button>
                      )}
                      <button
                        type="button"
                        className="laguna-card-cta"
                        onClick={openNewAdForm}
                      >
                        + Tambah Iklan
                      </button>
                    </div>
                  </div>

                  {/* Summary Metrics */}
                  <div className="admin-kpi-strip">
                    <div className="admin-kpi">
                      <span className="admin-kpi-label">Total Iklan</span>
                      <strong className="admin-kpi-val">{ads.length}</strong>
                    </div>
                    <div className="admin-kpi">
                      <span className="admin-kpi-label">Tayang Aktif</span>
                      <strong className="admin-kpi-val">
                        {ads.filter((a) => a.active !== false).length}
                      </strong>
                    </div>
                    <div className="admin-kpi">
                      <span className="admin-kpi-label">Total Foto Produk</span>
                      <strong className="admin-kpi-val">{totalPhotosCount}</strong>
                    </div>
                  </div>

                  {/* Add / Edit Form */}
                  {showAdForm && (
                    <form className="admin-form" onSubmit={handleSaveAd}>
                      <div className="admin-form-head">
                        <h4>
                          {editingAdId ? "Ubah Iklan" : "Tambah Iklan Baru"}
                        </h4>
                        <button
                          type="button"
                          className="admin-btn-subtle"
                          onClick={() => {
                            setShowAdForm(false);
                            setEditingAdId(null);
                          }}
                        >
                          Batal
                        </button>
                      </div>

                      <div className="admin-form-grid">
                        <label className="admin-field">
                          <span>Judul Iklan *</span>
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={adForm.title}
                            onChange={(e) =>
                              setAdForm((p) => ({ ...p, title: e.target.value }))
                            }
                            placeholder="Contoh: VPN Remote Mikrotik"
                          />
                        </label>

                        <label className="admin-field">
                          <span>Kategori *</span>
                          <select
                            value={adForm.category}
                            onChange={(e) =>
                              setAdForm((p) => ({
                                ...p,
                                category: e.target.value as LagunaServiceCategory,
                              }))
                            }
                          >
                            <option value="vpn">VPN Remote</option>
                            <option value="monitoring">Monitor Jaringan</option>
                            <option value="setting">Jasa Setting</option>
                            <option value="promo">Promo Lainnya</option>
                          </select>
                        </label>

                        <label className="admin-field">
                          <span>Harga / Label Penawaran *</span>
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={adForm.priceLabel}
                            onChange={(e) =>
                              setAdForm((p) => ({ ...p, priceLabel: e.target.value }))
                            }
                            placeholder="Contoh: Mulai Rp 10K / bulan"
                          />
                        </label>

                        <label className="admin-field">
                          <span>Subjudul Singkat</span>
                          <input
                            type="text"
                            maxLength={120}
                            value={adForm.subtitle}
                            onChange={(e) =>
                              setAdForm((p) => ({ ...p, subtitle: e.target.value }))
                            }
                            placeholder="Contoh: Akses router dari mana saja"
                          />
                        </label>

                        <label className="admin-field">
                          <span>Catatan Garansi / Promo</span>
                          <input
                            type="text"
                            maxLength={80}
                            value={adForm.warrantyNote}
                            onChange={(e) =>
                              setAdForm((p) => ({
                                ...p,
                                warrantyNote: e.target.value,
                              }))
                            }
                            placeholder="Contoh: Bergaransi 1 Bulan"
                          />
                        </label>

                        <label className="admin-field">
                          <span>Urutan Tampil (0–999)</span>
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={adForm.sortOrder}
                            onChange={(e) =>
                              setAdForm((p) => ({
                                ...p,
                                sortOrder: Number(e.target.value) || 0,
                              }))
                            }
                          />
                        </label>
                      </div>

                      <label className="admin-field">
                        <span>Deskripsi Iklan *</span>
                        <textarea
                          rows={3}
                          required
                          maxLength={500}
                          value={adForm.description}
                          onChange={(e) =>
                            setAdForm((p) => ({
                              ...p,
                              description: e.target.value,
                            }))
                          }
                          placeholder="Jelaskan keunggulan produk atau layanan ini…"
                        />
                      </label>

                      <div className="admin-form-grid">
                        <label className="admin-field">
                          <span>Daftar Fitur (1 baris per poin, maks 10)</span>
                          <textarea
                            rows={4}
                            value={highlightsText}
                            onChange={(e) => setHighlightsText(e.target.value)}
                            placeholder={"Remote Winbox & Webfig\nAkses API Router\nKoneksi Stabil 24/7"}
                          />
                        </label>

                        <label className="admin-field">
                          <span>Teks Otomatis WhatsApp</span>
                          <textarea
                            rows={4}
                            maxLength={300}
                            value={adForm.whatsappText}
                            onChange={(e) =>
                              setAdForm((p) => ({
                                ...p,
                                whatsappText: e.target.value,
                              }))
                            }
                            placeholder="Halo Laguna Network, saya tertarik dengan produk ini…"
                          />
                        </label>
                      </div>

                      {/* Multi-Photo Upload & Auto-Slide Preview */}
                      <div className="admin-photos-block">
                        <div className="admin-photos-head">
                          <div>
                            <strong>
                              Foto Produk ({adForm.imageUrls.length} / {MAX_AD_IMAGES})
                            </strong>
                            <p className="admin-muted">
                              Tambah 2 foto atau lebih agar foto produk otomatis bergerak slide di semua perangkat.
                            </p>
                          </div>
                          <label className="admin-upload-btn">
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              disabled={
                                saving || adForm.imageUrls.length >= MAX_AD_IMAGES
                              }
                              onChange={handleUploadProductFiles}
                            />
                            Upload Foto dari Perangkat
                          </label>
                        </div>

                        <div className="admin-url-row">
                          <input
                            type="url"
                            value={newPhotoUrl}
                            onChange={(e) => setNewPhotoUrl(e.target.value)}
                            placeholder="Atau tempel URL foto (https://…)"
                          />
                          <button
                            type="button"
                            className="admin-btn-subtle"
                            disabled={
                              !newPhotoUrl.trim() ||
                              adForm.imageUrls.length >= MAX_AD_IMAGES
                            }
                            onClick={handleAddPhotoUrl}
                          >
                            + Tambah URL
                          </button>
                        </div>

                        {adForm.imageUrls.length > 0 && (
                          <div className="admin-photo-editor-layout">
                            <div className="admin-photo-preview-box">
                              <ProductPhotoSlider
                                images={adForm.imageUrls}
                                altBase={adForm.title || "Preview Produk"}
                                category={adForm.category}
                                fallbackTitle={adForm.title || "Preview"}
                                autoSlideMs={2500}
                                compact
                              />
                            </div>
                            <div className="admin-photo-thumbs">
                              {adForm.imageUrls.map((url, idx) => (
                                <div className="admin-photo-thumb" key={`${url}-${idx}`}>
                                  <img
                                    src={url}
                                    alt={`Foto ${idx + 1}`}
                                    referrerPolicy="no-referrer"
                                  />
                                  <div className="admin-photo-thumb-actions">
                                    <span>#{idx + 1}</span>
                                    <div>
                                      <button
                                        type="button"
                                        aria-label="Geser kiri"
                                        disabled={idx === 0}
                                        onClick={() => moveAdPhoto(idx, -1)}
                                      >
                                        &lsaquo;
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="Geser kanan"
                                        disabled={idx === adForm.imageUrls.length - 1}
                                        onClick={() => moveAdPhoto(idx, 1)}
                                      >
                                        &rsaquo;
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="Hapus foto"
                                        className="is-danger"
                                        onClick={() => removeAdPhoto(idx)}
                                      >
                                        &times;
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="admin-checkboxes">
                        <label className="admin-check">
                          <input
                            type="checkbox"
                            checked={adForm.active}
                            onChange={(e) =>
                              setAdForm((p) => ({ ...p, active: e.target.checked }))
                            }
                          />
                          <span>Aktif (tayang ke semua pengunjung)</span>
                        </label>
                        <label className="admin-check">
                          <input
                            type="checkbox"
                            checked={adForm.featured}
                            onChange={(e) =>
                              setAdForm((p) => ({
                                ...p,
                                featured: e.target.checked,
                              }))
                            }
                          />
                          <span>Tampilkan lebar penuh (Iklan Utama)</span>
                        </label>
                      </div>

                      <div className="admin-form-footer">
                        <button
                          type="submit"
                          className="laguna-card-cta"
                          disabled={saving}
                        >
                          {saving
                            ? "Menyimpan…"
                            : editingAdId
                            ? "Simpan Perubahan"
                            : "Terbitkan Iklan"}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Ads List Table */}
                  {ads.length === 0 ? (
                    <div className="admin-empty">
                      <p>
                        Belum ada iklan di database cloud. Klik{" "}
                        <strong>Impor 3 Iklan Awal</strong> untuk menyalin iklan
                        Laguna ke database, atau klik <strong>+ Tambah Iklan</strong>{" "}
                        untuk membuat iklan baru.
                      </p>
                    </div>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Iklan</th>
                            <th>Kategori</th>
                            <th>Harga</th>
                            <th>Foto</th>
                            <th>Status</th>
                            <th className="is-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ads.map((ad) => {
                            const photoCount =
                              ad.imageUrls?.length || (ad.imageUrl ? 1 : 0);
                            return (
                              <tr key={ad.id}>
                                <td>
                                  <div className="admin-row-title">{ad.title}</div>
                                  <div className="admin-row-sub">
                                    {ad.subtitle || ad.description.slice(0, 64)}
                                  </div>
                                </td>
                                <td>{CATEGORY_LABELS[ad.category] || ad.category}</td>
                                <td className="admin-mono">{ad.priceLabel}</td>
                                <td className="admin-mono">
                                  {photoCount} foto
                                  {photoCount >= 2 ? " · Slide" : ""}
                                </td>
                                <td>
                                  <span
                                    className={`admin-status ${
                                      ad.active !== false
                                        ? "is-live"
                                        : "is-draft"
                                    }`}
                                  >
                                    {ad.active !== false ? "Aktif" : "Draft"}
                                  </span>
                                </td>
                                <td className="is-right">
                                  <div className="admin-row-actions">
                                    <button
                                      type="button"
                                      className="admin-btn-link"
                                      onClick={() => openEditAdForm(ad)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-btn-link"
                                      disabled={saving}
                                      onClick={() => handleToggleAdActive(ad)}
                                    >
                                      {ad.active !== false ? "Sembunyikan" : "Tayangkan"}
                                    </button>
                                    <button
                                      type="button"
                                      className="admin-btn-link is-danger"
                                      disabled={saving}
                                      onClick={() => handleDeleteAd(ad)}
                                    >
                                      Hapus
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: PLAYER NAME HISTORY */}
              {activeTab === "history" && (
                <div className="admin-panel">
                  <div className="admin-panel-head">
                    <div>
                      <h3 className="admin-section-title">Riwayat Nama Pemain</h3>
                      <p className="admin-muted">
                        Tercatat otomatis setiap kali pengunjung memasukkan nama atau memulai game di arcade.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="admin-btn-subtle"
                      disabled={filteredHistory.length === 0}
                      onClick={handleExportHistoryCsv}
                    >
                      Ekspor CSV
                    </button>
                  </div>

                  <div className="admin-kpi-strip">
                    <div className="admin-kpi">
                      <span className="admin-kpi-label">Total Input Nama</span>
                      <strong className="admin-kpi-val">{history.length}</strong>
                    </div>
                    <div className="admin-kpi">
                      <span className="admin-kpi-label">Nama Unik</span>
                      <strong className="admin-kpi-val">{uniquePlayerCount}</strong>
                    </div>
                    <div className="admin-kpi">
                      <span className="admin-kpi-label">Pemain Terbaru</span>
                      <strong className="admin-kpi-val is-text">
                        {history[0]?.playerName || "—"}
                      </strong>
                    </div>
                  </div>

                  <div className="admin-filter-row">
                    <input
                      type="search"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Cari nama pemain, hero, atau judul game…"
                      aria-label="Cari riwayat nama pemain"
                    />
                    <select
                      value={historyGenre}
                      onChange={(e) => setHistoryGenre(e.target.value)}
                      aria-label="Filter genre"
                    >
                      <option value="all">Semua Genre</option>
                      <option value="runner">Runner</option>
                      <option value="shooter">Shooter</option>
                      <option value="maze">Maze</option>
                      <option value="breakout">Breakout</option>
                      <option value="dodger">Dodger</option>
                      <option value="platformer">Platformer</option>
                      <option value="classics">Classics</option>
                    </select>
                  </div>

                  {filteredHistory.length === 0 ? (
                    <div className="admin-empty">
                      <p>
                        Belum ada riwayat nama pemain yang cocok. Coba masukkan nama di halaman arcade utama untuk melihat datanya masuk secara otomatis.
                      </p>
                    </div>
                  ) : (
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>Waktu</th>
                            <th>Nama Pemain</th>
                            <th>Genre</th>
                            <th>Hero / Game</th>
                            <th>Aktivitas</th>
                            <th className="is-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredHistory.map((item) => (
                            <tr key={item.id}>
                              <td className="admin-mono">
                                {formatTimestamp(item.createdAtMs)}
                              </td>
                              <td>
                                <strong>{item.playerName}</strong>
                              </td>
                              <td className="admin-mono">{item.genre}</td>
                              <td>
                                {item.gameTitle || item.hero || "—"}
                              </td>
                              <td>{SOURCE_LABELS[item.source] || item.source}</td>
                              <td className="is-right">
                                <button
                                  type="button"
                                  className="admin-btn-link is-danger"
                                  disabled={saving}
                                  onClick={() => handleDeleteHistory(item.id)}
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: BRAND & CONTACT SETTINGS */}
              {activeTab === "settings" && (
                <form className="admin-panel" onSubmit={handleSaveSettings}>
                  <div className="admin-panel-head">
                    <div>
                      <h3 className="admin-section-title">Pengaturan Banner &amp; Kontak</h3>
                      <p className="admin-muted">
                        Ubah judul utama, nomor WhatsApp, alamat, serta galeri foto banner slide otomatis.
                      </p>
                    </div>
                    <button
                      type="submit"
                      className="laguna-card-cta"
                      disabled={saving}
                    >
                      {saving ? "Menyimpan…" : "Simpan Pengaturan"}
                    </button>
                  </div>

                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Nama Brand *</span>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={settingsForm.brandName}
                        onChange={(e) =>
                          setSettingsForm((p) => ({
                            ...p,
                            brandName: e.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="admin-field">
                      <span>Tagline *</span>
                      <input
                        type="text"
                        required
                        maxLength={160}
                        value={settingsForm.tagline}
                        onChange={(e) =>
                          setSettingsForm((p) => ({
                            ...p,
                            tagline: e.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="admin-field">
                      <span>URL WhatsApp *</span>
                      <input
                        type="url"
                        required
                        maxLength={200}
                        value={settingsForm.whatsappUrl}
                        onChange={(e) =>
                          setSettingsForm((p) => ({
                            ...p,
                            whatsappUrl: e.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="admin-field">
                      <span>Nomor WhatsApp Tampil *</span>
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={settingsForm.phoneDisplay}
                        onChange={(e) =>
                          setSettingsForm((p) => ({
                            ...p,
                            phoneDisplay: e.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="admin-field">
                      <span>Alamat *</span>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={settingsForm.address}
                        onChange={(e) =>
                          setSettingsForm((p) => ({
                            ...p,
                            address: e.target.value,
                          }))
                        }
                      />
                    </label>

                    <label className="admin-field">
                      <span>Judul Footer Kontak *</span>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={settingsForm.ctaHeadline}
                        onChange={(e) =>
                          setSettingsForm((p) => ({
                            ...p,
                            ctaHeadline: e.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>

                  <label className="admin-field">
                    <span>Deskripsi Utama Banner *</span>
                    <textarea
                      rows={3}
                      required
                      maxLength={400}
                      value={settingsForm.leadText}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          leadText: e.target.value,
                        }))
                      }
                    />
                  </label>

                  <label className="admin-field">
                    <span>Deskripsi Footer Kontak *</span>
                    <textarea
                      rows={2}
                      required
                      maxLength={300}
                      value={settingsForm.ctaDescription}
                      onChange={(e) =>
                        setSettingsForm((p) => ({
                          ...p,
                          ctaDescription: e.target.value,
                        }))
                      }
                    />
                  </label>

                  {/* Hero Banner Multi-Photos */}
                  <div className="admin-photos-block">
                    <div className="admin-photos-head">
                      <div>
                        <strong>
                          Foto Banner Utama ({settingsForm.heroImageUrls.length} / {MAX_AD_IMAGES})
                        </strong>
                        <p className="admin-muted">
                          Tambahkan lebih dari 1 foto agar banner utama bergeser slide secara otomatis.
                        </p>
                      </div>
                      <label className="admin-upload-btn">
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          disabled={
                            saving ||
                            settingsForm.heroImageUrls.length >= MAX_AD_IMAGES
                          }
                          onChange={handleUploadHeroFiles}
                        />
                        Upload Foto Banner
                      </label>
                    </div>

                    <div className="admin-url-row">
                      <input
                        type="url"
                        value={newHeroPhotoUrl}
                        onChange={(e) => setNewHeroPhotoUrl(e.target.value)}
                        placeholder="Atau tempel URL foto banner (https://…)"
                      />
                      <button
                        type="button"
                        className="admin-btn-subtle"
                        disabled={
                          !newHeroPhotoUrl.trim() ||
                          settingsForm.heroImageUrls.length >= MAX_AD_IMAGES
                        }
                        onClick={handleAddHeroPhotoUrl}
                      >
                        + Tambah URL
                      </button>
                    </div>

                    {settingsForm.heroImageUrls.length > 0 && (
                      <div className="admin-photo-thumbs">
                        {settingsForm.heroImageUrls.map((url, idx) => (
                          <div className="admin-photo-thumb" key={`${url}-${idx}`}>
                            <img
                              src={url}
                              alt={`Banner ${idx + 1}`}
                              referrerPolicy="no-referrer"
                            />
                            <div className="admin-photo-thumb-actions">
                              <span>#{idx + 1}</span>
                              <button
                                type="button"
                                aria-label="Hapus foto banner"
                                className="is-danger"
                                onClick={() =>
                                  setSettingsForm((p) => ({
                                    ...p,
                                    heroImageUrls: p.heroImageUrls.filter(
                                      (_, i) => i !== idx
                                    ),
                                  }))
                                }
                              >
                                &times;
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </form>
              )}

              {/* TAB 4: ADMIN ACCOUNT (CHANGE USERNAME & PASSWORD) */}
              {activeTab === "account" && (
                <form className="admin-panel" onSubmit={handleChangeCredentials}>
                  <div className="admin-panel-head">
                    <div>
                      <h3 className="admin-section-title">
                        Ubah Username &amp; Password Admin
                      </h3>
                      <p className="admin-muted">
                        Login aktif saat ini: <strong>@{adminUsername}</strong>.
                        Perubahan kredensial langsung berlaku untuk semua perangkat
                        dan otomatis mengeluarkan sesi lain.
                      </p>
                    </div>
                  </div>

                  {authStatus?.hasEnvOverride ? (
                    <div className="admin-empty">
                      <p>
                        <strong>ADMIN_PASSWORD</strong> sedang diatur melalui
                        Environment Secret server. Untuk mengubah password dari
                        dashboard, kosongkan secret{" "}
                        <code>ADMIN_PASSWORD</code> di pengaturan Secrets terlebih
                        dahulu.
                      </p>
                    </div>
                  ) : (
                    <div className="admin-account-card">
                      <label className="admin-field">
                        <span>Password Saat Ini *</span>
                        <div className="admin-password-wrap">
                          <input
                            type={showAccountPass ? "text" : "password"}
                            required
                            autoComplete="current-password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Masukkan password saat ini untuk verifikasi"
                          />
                          <button
                            type="button"
                            className="admin-pass-toggle"
                            onClick={() => setShowAccountPass((v) => !v)}
                          >
                            {showAccountPass ? "Sembunyi" : "Lihat"}
                          </button>
                        </div>
                      </label>

                      <label className="admin-field">
                        <span>Username Baru *</span>
                        <input
                          type="text"
                          required
                          minLength={3}
                          maxLength={32}
                          autoComplete="username"
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="Username baru (3–32 karakter)"
                        />
                      </label>

                      <div className="admin-form-grid">
                        <label className="admin-field">
                          <span>Password Baru (kosongkan jika tidak ganti)</span>
                          <input
                            type={showAccountPass ? "text" : "password"}
                            minLength={6}
                            maxLength={128}
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="Minimal 6 karakter"
                          />
                        </label>

                        <label className="admin-field">
                          <span>Konfirmasi Password Baru</span>
                          <input
                            type={showAccountPass ? "text" : "password"}
                            minLength={6}
                            maxLength={128}
                            autoComplete="new-password"
                            required={newPassword.length > 0}
                            value={confirmNewPassword}
                            onChange={(e) => setConfirmNewPassword(e.target.value)}
                            placeholder="Ulangi password baru"
                          />
                        </label>
                      </div>

                      <div className="admin-form-footer">
                        <button
                          type="submit"
                          className="laguna-card-cta"
                          disabled={saving}
                        >
                          {saving
                            ? "Menyimpan…"
                            : "Simpan Username & Password"}
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
