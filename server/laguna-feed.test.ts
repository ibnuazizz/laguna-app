import test from "node:test";
import assert from "node:assert/strict";
import {
  isAllowedLagunaImageUrl,
  parseLagunaHtml,
  getFallbackLagunaFeed,
  toProxiedImageUrl,
} from "./laguna-feed";

test("isAllowedLagunaImageUrl allows only valid Google Sites and Googleusercontent HTTPS image hosts", () => {
  assert.equal(
    isAllowedLagunaImageUrl(
      "https://sites.google.com/sitesv-images-rt/APXyLQabc123=w1280"
    ),
    true
  );
  assert.equal(
    isAllowedLagunaImageUrl("https://lh3.googleusercontent.com/abc123"),
    true
  );
  assert.equal(isAllowedLagunaImageUrl("http://127.0.0.1:8787/secret"), false);
  assert.equal(isAllowedLagunaImageUrl("https://evil.example.com/a.jpg"), false);
  assert.equal(
    isAllowedLagunaImageUrl("https://sites.google.com/view/laguna-produk/beranda"),
    false
  );
  assert.equal(isAllowedLagunaImageUrl("javascript:alert(1)"), false);
});

test("parseLagunaHtml extracts real Laguna Network services, prices, contact, subpages, and proxied images", () => {
  const sampleHtml = `
    <html>
      <head><title>Laguna Network</title></head>
      <body>
        <nav>
          <a href="/view/laguna-produk/beranda">Beranda</a>
          <a href="/view/laguna-produk/daftar-harga">Daftar Harga</a>
          <a href="/view/laguna-produk/vpn">VPN</a>
        </nav>
        <section style="background-image: url(https://sites.google.com/sitesv-images-rt/HERO_IMG=w16383)">
          <h1>Laguna Network</h1>
          <p>POWERING CONNECTIVITY. GUARDING THE FUTURE 😉</p>
        </section>
        <section>
          <img src="https://sites.google.com/sitesv-images-rt/VPN_IMG=w1280" />
          <h2>VPN REMOTE</h2>
          <p>Dapat remote Winbox, Webfig, API, dll</p>
          <p>Harga mulai 10K/bulan</p>
        </section>
        <section>
          <img src="https://sites.google.com/sitesv-images-rt/MON_IMG=w1280" />
          <h2>MONITOR JARINGAN</h2>
          <p>Sistem ini cocok untuk penyedia layanan RT/RW-Net atau siapa saja yang ingin memantau topologi jaringan, status klien, dan jalur kabel dengan fitur lengkap.</p>
          <p>Fitur</p>
          <p>Whatsapp Gateway</p>
          <p>Monitor traffic</p>
          <p>Create Hotspot,PPPOE via</p>
          <p>plikasi</p>
          <p>Map Lokasi Client</p>
          <p>Harga Mulai 150k/bulan</p>
        </section>
        <section>
          <img src="https://sites.google.com/sitesv-images-rt/SET_IMG=w1280" />
          <h2>Jasa Setting</h2>
          <p>Mikrotik</p>
          <p>OLT</p>
          <p>jaringan Kantor</p>
          <p>Layanan kami bergaransi 1 Bulan</p>
        </section>
        <section>
          <a href="https://www.google.com/url?q=https%3A%2F%2Fwa.me%2F6285117217443">Hubungi Kami</a>
          <p>+62 851-1721-7443</p>
          <p>: Beteng Bligo Ngluwar Magelang</p>
        </section>
      </body>
    </html>
  `;

  const feed = parseLagunaHtml(sampleHtml, "2026-12-16T00:00:00.000Z");
  assert.equal(feed.sourceStatus, "live");
  assert.equal(feed.brandName, "Laguna Network");
  assert.equal(feed.tagline, "POWERING CONNECTIVITY. GUARDING THE FUTURE");
  assert.equal(feed.whatsappUrl, "https://wa.me/6285117217443");
  assert.equal(feed.phoneDisplay, "+62 851-1721-7443");
  assert.equal(feed.address, "Beteng Bligo Ngluwar Magelang");
  assert.equal(
    feed.heroImageUrl,
    toProxiedImageUrl("https://sites.google.com/sitesv-images-rt/HERO_IMG=w16383")
  );
  assert.equal(feed.services.length, 3);
  const vpn = feed.services.find((s) => s.id === "vpn-remote")!;
  const monitor = feed.services.find((s) => s.id === "monitor-jaringan")!;
  const setting = feed.services.find((s) => s.id === "jasa-setting")!;
  assert.equal(vpn.priceLabel, "Mulai Rp 10K / bulan");
  assert.equal(
    vpn.imageUrl,
    toProxiedImageUrl("https://sites.google.com/sitesv-images-rt/VPN_IMG=w1280")
  );
  assert.equal(monitor.priceLabel, "Mulai Rp 150K / bulan");
  assert.ok(
    monitor.highlights.includes("Create Hotspot & PPPoE via Aplikasi")
  );
  assert.equal(setting.warrantyNote, "Layanan kami bergaransi 1 Bulan");
  assert.equal(feed.subpages.length, 3);
});

test("parseLagunaHtml returns safe fallback data when HTML is empty or malformed", () => {
  const feed = parseLagunaHtml("<html></html>");
  const fallback = getFallbackLagunaFeed(feed.syncedAt);
  assert.equal(feed.sourceStatus, "fallback");
  assert.equal(feed.services.length, fallback.services.length);
  assert.equal(feed.whatsappUrl, "https://wa.me/6285117217443");
});
