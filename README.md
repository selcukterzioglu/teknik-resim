# Teknik Resim

Teknik resim derslerinde anlatım ve çizim için bağımlılıksız bir program: 2B çizim, elektrik-elektronik sembolleri, 3B parçadan görünüş çıkarma ve adım adım ders sunumu.

![Görünüş çıkarma çalışma alanı](docs/img/gorunus.png)

**[Resimli kullanma kılavuzu](https://selcukterzioglu.github.io/teknik-resim/)**

## İndirip çalıştırmak

[Son sürümü indirin](https://github.com/selcukterzioglu/teknik-resim/releases/latest), zip'i açın:

- **Windows 10/11:** `Teknik Resim.exe`
- **Windows 7/8:** `Teknik Resim (Windows Eski).exe` (Chrome 109 gerekir)
- **Linux:** `Teknik Resim (Linux).com`

Kurulum ve internet gerekmez; klasör USB bellekten de çalışır. Veriler programın yanındaki gizli `.veri` klasöründe durur.

İnternet varsa program açılışta GitHub'daki son sürümü denetler; onay verirseniz indirip kendini günceller. İnternet yoksa hiçbir şey sormadan açılır.

Depoyu indirip `TeknikResim.html` dosyasını tarayıcıda açmak da yeterlidir; o zaman veriler tarayıcıda saklanır.

## Kaynaktan derlemek

Go, Python 3, Node ve rsvg-convert gerekir: `node tools/paketle.mjs`. Sonuç `dagitim/` klasörüne yazılır. Sürüm numarası `VERSION` dosyasındadır.

## Lisans

[MIT](LICENSE). Logo ve ad MIT lisansı kapsamı dışındadır.
