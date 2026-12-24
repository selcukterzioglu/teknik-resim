/* Bağımsız sürümde çizimleri programın klasöründe tutar. TeknikResim.html doğrudan açıldığında
   (file://) hiçbir şey yapmaz; veriler her zamanki gibi tarayıcıda kalır. */
(() => {
  "use strict";
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1") return;

  const PREFIX = "teknikResim";
  const fromUrl = new URLSearchParams(location.search).get("k");
  if (fromUrl) sessionStorage.setItem("teknikresim-anahtar", fromUrl);
  const key = sessionStorage.getItem("teknikresim-anahtar");
  if (!key) return;

  // Pencereyi ekrana sığdır (Edge uygulama penceresinde --start-maximized seçeneğini yok sayıyor).
  // Yalnız Windows: Wayland taşımayı yok sayıp büyütmeyi uygular, pencere ekrandan sağa taşar.
  if (fromUrl && navigator.userAgent.includes("Windows")) {
    window.moveTo(screen.availLeft || 0, screen.availTop || 0);
    window.resizeTo(screen.availWidth, screen.availHeight);
  }

  const api = (path) => `/api/${path}?k=${encodeURIComponent(key)}`;
  const ownKeys = () => Object.keys(localStorage).filter((name) => name.startsWith(PREFIX));
  const snapshot = () => JSON.stringify(Object.fromEntries(ownKeys().map((name) => [name, localStorage.getItem(name)])));

  // Uygulama kodundan önce, eşzamanlı: klasördeki veri tek doğru kaynaktır.
  const request = new XMLHttpRequest();
  request.open("GET", api("veri"), false);
  request.send();
  if (request.status !== 200) return;
  const stored = JSON.parse(request.responseText);
  ownKeys().forEach((name) => localStorage.removeItem(name));
  Object.entries(stored).forEach(([name, value]) => localStorage.setItem(name, value));

  let queue = Promise.resolve();
  let pending = false;
  let warned = false;
  function save() {
    if (pending) return;
    pending = true;
    queue = queue.then(() => new Promise((done) => setTimeout(done, 150))).then(async () => {
      pending = false;
      const response = await fetch(api("veri"), { method: "POST", body: snapshot() });
      if (!response.ok) throw new Error(response.status);
      warned = false;
    }).catch(() => {
      pending = false;
      if (!warned) alert("Veriler program klasörüne yazılamadı. Programı yeniden açın.");
      warned = true;
    });
  }

  ["setItem", "removeItem"].forEach((method) => {
    const original = Storage.prototype[method];
    Storage.prototype[method] = function (name, ...rest) {
      original.call(this, name, ...rest);
      if (this === localStorage && String(name).startsWith(PREFIX)) save();
    };
  });

  const ping = () => fetch(api("yasiyor")).catch(() => {});
  ping();
  setInterval(ping, 3000);
  addEventListener("pageshow", ping);
  // Sayfa yüklendikten sonra eklenir: uygulamanın kapanıştaki son kaydından sonra çalışsın
  addEventListener("load", () => addEventListener("pagehide", () => {
    navigator.sendBeacon(api("veri"), snapshot());
    navigator.sendBeacon(api("veda"));
  }));
})();
