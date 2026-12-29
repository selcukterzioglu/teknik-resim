package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func paketYap(t *testing.T, dosyalar map[string]string) []byte {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for ad, icerik := range dosyalar {
		w, err := z.Create(ad)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(icerik))
	}
	z.Close()
	return b.Bytes()
}

// Sahte yayın sunucusu ve eski sürümün durduğu klasörle bir program.
func guncellemeKur(t *testing.T, paket []byte, ozet string) *sunucu {
	var sahte *httptest.Server
	sahte = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/paket" {
			w.Write(paket)
			return
		}
		fmt.Fprintf(w, `{"tag_name":"v1.2.0","assets":[{"name":"Teknik-Resim-1.2.0.zip","browser_download_url":"%s/paket","size":%d,"digest":"sha256:%s"}]}`,
			sahte.URL, len(paket), ozet)
	}))
	t.Cleanup(sahte.Close)
	klasor := t.TempDir()
	s := yeniSunucu(filepath.Join(klasor, ".veri"), "gizli", "127.0.0.1:1", fstest.MapFS{})
	for ad, icerik := range map[string]string{windowsDosyasi: "eski exe", eskiDosyasi: "eski win7", linuxDosyasi: "eski linux", ".veri/abc.json": `{"a":1}`} {
		yol := filepath.Join(klasor, ad)
		os.MkdirAll(filepath.Dir(yol), 0o700)
		os.WriteFile(yol, []byte(icerik), 0o600)
	}
	s.guncel = &guncelleyici{klasor: klasor, surum: "1.1.0", adres: sahte.URL, onek: sahte.URL, istemci: sahte.Client()}
	return s
}

func guncellemeIste(s *sunucu, yontem, yol string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(yontem, "/api/guncelleme"+yol, nil)
	r.Host = s.adres
	r.Header.Set("X-Anahtar", "gizli")
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	return w
}

func kurVeBekle(t *testing.T, s *sunucu) ilerleme {
	if k := guncellemeIste(s, "POST", "/kur").Code; k != http.StatusAccepted {
		t.Fatal("kur:", k)
	}
	for n := 0; n < 500; n++ {
		var i ilerleme
		json.Unmarshal(guncellemeIste(s, "GET", "/ilerleme").Body.Bytes(), &i)
		if i.Asama == "bitti" || i.Asama == "hata" {
			return i
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("kurulum bitmedi")
	return ilerleme{}
}

func oku(s *sunucu, ad string) string {
	b, _ := os.ReadFile(filepath.Join(s.guncel.klasor, ad))
	return string(b)
}

var yeniDosyalar = map[string]string{
	"Teknik Resim/" + windowsDosyasi:       "yeni exe",
	"Teknik Resim/" + eskiDosyasi:          "yeni win7",
	"Teknik Resim/" + linuxDosyasi:         "yeni linux",
	"Teknik Resim/app/OKU BENİ.txt":        "yeni yazı",
	"Teknik Resim/.veri/abc.json":          "{}",
	"Teknik Resim/.veri/kullanicilar.json": "{}",
}

func TestGuncelleme(t *testing.T) {
	paket := paketYap(t, yeniDosyalar)
	s := guncellemeKur(t, paket, fmt.Sprintf("%x", sha256.Sum256(paket)))
	if k := guncellemeIste(s, "POST", "/kur").Code; k != http.StatusConflict {
		t.Fatal("denetlemeden kurulmamalı:", k)
	}
	if g := guncellemeIste(s, "POST", "/denetle").Body.String(); !strings.Contains(g, `"yeni":{"surum":"1.2.0"`) {
		t.Fatal("yeni sürüm bulunmalı:", g)
	}
	if k := guncellemeIste(s, "POST", "/yeniden").Code; k != http.StatusConflict {
		t.Fatal("kurulmadan yeniden başlatılmamalı:", k)
	}
	if i := kurVeBekle(t, s); i.Asama != "bitti" {
		t.Fatal(i.Hata)
	}
	for ad, beklenen := range map[string]string{windowsDosyasi: "yeni exe", eskiDosyasi: "yeni win7", linuxDosyasi: "yeni linux", "app/OKU BENİ.txt": "yeni yazı", ".veri/abc.json": `{"a":1}`, ".veri/kullanicilar.json": ""} {
		if g := oku(s, ad); g != beklenen {
			t.Fatalf("%s: %q", ad, g)
		}
	}
	s.guncel.temizle()
	if _, err := os.Stat(s.guncel.calisma()); err == nil {
		t.Fatal("çalışma klasörü kalmamalı")
	}
}

func TestBozukPaketKurulmaz(t *testing.T) {
	eksik := paketYap(t, map[string]string{"Teknik Resim/" + windowsDosyasi: "yalnız exe"})
	disari := paketYap(t, map[string]string{windowsDosyasi: "a", eskiDosyasi: "e", linuxDosyasi: "b", "../disari": "c"})
	saglam := paketYap(t, yeniDosyalar)
	for ad, d := range map[string]struct {
		paket []byte
		ozet  string
	}{
		"yanlış özet": {saglam, strings.Repeat("0", 64)},
		"eksik dosya": {eksik, fmt.Sprintf("%x", sha256.Sum256(eksik))},
		"klasör dışı": {disari, fmt.Sprintf("%x", sha256.Sum256(disari))},
	} {
		s := guncellemeKur(t, d.paket, d.ozet)
		guncellemeIste(s, "POST", "/denetle")
		if i := kurVeBekle(t, s); i.Asama != "hata" {
			t.Fatal(ad, "kurulmamalıydı")
		}
		if oku(s, windowsDosyasi) != "eski exe" || oku(s, linuxDosyasi) != "eski linux" {
			t.Fatal(ad, "eski program bozuldu")
		}
	}
}

func TestDegistirmeGeriAlinir(t *testing.T) {
	k := t.TempDir()
	yeniK := filepath.Join(k, "yeni")
	os.MkdirAll(yeniK, 0o755)
	os.WriteFile(filepath.Join(k, "bir"), []byte("eski"), 0o644)
	os.WriteFile(filepath.Join(yeniK, "bir"), []byte("yeni"), 0o644)
	if degistir(k, yeniK, filepath.Join(k, "eski"), []string{"bir", "olmayan"}) == nil {
		t.Fatal("hata beklenirdi")
	}
	if b, _ := os.ReadFile(filepath.Join(k, "bir")); string(b) != "eski" {
		t.Fatal("geri alınmadı:", string(b))
	}
}

func TestInternetYoksaSessiz(t *testing.T) {
	s := guncellemeKur(t, []byte("x"), "00")
	s.guncel.adres = "http://127.0.0.1:9/yok"
	k := guncellemeIste(s, "POST", "/denetle")
	if k.Code != http.StatusOK || !strings.Contains(k.Body.String(), `"yeni":null`) || strings.Contains(k.Body.String(), "hata") {
		t.Fatal("sessiz kalmalı:", k.Code, k.Body.String())
	}
}

func TestSurumKarsilastirma(t *testing.T) {
	if !dahaYeni("1.10.0", "1.9.9") || dahaYeni("1.0.0", "1.0.0") || dahaYeni("0.9.0", "1.0.0") || dahaYeni("2.0", "1.0.0") {
		t.Fatal("sürüm karşılaştırma yanlış")
	}
}
