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

  // Güncelleme: açılışta sorulur. İnternet yoksa ya da denetlenemezse sessizce devam edilir.
  const guncelleme = async (yol, method = "POST") => {
    const response = await fetch(api(`guncelleme/${yol}`), { method });
    if (!response.ok) throw new Error(response.status);
    return response;
  };
  const bekle = (ms) => new Promise((done) => setTimeout(done, ms));
  function guncellemeOner({ surum, yeni }) {
    const box = document.createElement("dialog");
    box.setAttribute("aria-labelledby", "guncelleme-baslik");
    box.style.cssText = "margin:auto;width:min(420px,90vw);padding:16px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--text)";
    box.innerHTML = '<h3 id="guncelleme-baslik"></h3><p role="status" style="margin:12px 0"></p><progress hidden max="1" value="0" aria-label="Güncelleme ilerlemesi" style="width:100%"></progress>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px"><button class="btn outline">Sonra</button><button class="btn primary">Güncelle</button></div>';
    const [title, text, bar, buttons] = box.children;
    const [later, update] = buttons.children;
    title.textContent = `Yeni sürüm: ${yeni.surum}`;
    text.textContent = `Kullandığınız sürüm ${surum}. İndirme boyutu ${(yeni.boyut / 1048576).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB. ` +
      "Güncelleme bitince program yeniden açılır; verileriniz olduğu gibi kalır.";
    let busy = false;
    later.onclick = () => box.remove();
    box.oncancel = (event) => { if (busy) event.preventDefault(); };
    box.onclose = () => { if (busy) box.showModal(); else box.remove(); };
    // Uygulamanın kısayolları pencere açıkken çalışmasın
    box.onkeydown = (event) => event.stopPropagation();
    update.onclick = async () => {
      busy = true;
      later.disabled = update.disabled = true;
      bar.hidden = false;
      try {
        await guncelleme("kur");
        for (;;) {
          const state = await (await guncelleme("ilerleme", "GET")).json();
          if (state.asama === "hata") throw new Error(state.hata);
          if (state.asama === "bitti") break;
          bar.value = state.toplam ? state.yapilan / state.toplam : 0;
          text.textContent = { indiriliyor: "İndiriliyor…", dogrulaniyor: "Doğrulanıyor…", kopyalaniyor: "Dosyalar kopyalanıyor…" }[state.asama] + " Pencereyi kapatmayın.";
          await bekle(200);
        }
        bar.value = 1;
        text.textContent = "Güncellendi. Program yeniden açılıyor; bu pencere kendiliğinden kapanmazsa kapatın.";
        save();
        await queue; // son değişiklikler eski program kapanmadan yazılsın
        await guncelleme("yeniden");
        await bekle(1200);
        window.close();
      } catch (error) {
        busy = false;
        later.disabled = update.disabled = false;
        update.textContent = "Yeniden dene";
        bar.hidden = true;
        text.textContent = `Güncellenemedi: ${error.message}. Programınız eskisi gibi duruyor.`;
      }
    };
    document.body.append(box);
    box.showModal();
  }
  addEventListener("load", () => guncelleme("denetle").then((r) => r.json()).then((bilgi) => { if (bilgi.yeni) guncellemeOner(bilgi); }).catch(() => {}));
  // Sayfa yüklendikten sonra eklenir: uygulamanın kapanıştaki son kaydından sonra çalışsın
  addEventListener("load", () => addEventListener("pagehide", () => {
    navigator.sendBeacon(api("veri"), snapshot());
    navigator.sendBeacon(api("veda"));
  }));
})();
