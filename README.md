# onurakalins.github.io

Sürdürülebilirlik, uluslararası kararlar ve yasalar, karbon ayak izi ve CBAM üzerine Türkçe bilgi sitesi. Derleme adımı yok.

- `index.html`: bütün metinler
- `assets/style.css`: görünüm
- `assets/site.js`: açılış animasyonu ve ürün yaşam döngüsü geçişi

## Programın kurulum dosyasını ekleme

1. GitHub'da **Releases → Draft a new release** ile bir sürüm oluşturup kurulum dosyasını yükle. Depoya doğrudan ekleme: GitHub 100 MB üstü dosyaları reddeder.
2. Yayımlanan dosyanın bağlantısını kopyala.
3. `index.html` içinde `İNDİRME` yorumunu bul ve oradaki adımı uygula.

## Güncel tutulacak bilgiler

CBAM takvimi, TR ETS, TSRS ve CSRD eşikleri, ülke hedefleri ve yeni COP kararları.

## Kaş atölyesi (geçici)

`kas/` klasöründeki oyun siteden bağımsızdır. Kaldırmak için `kas/` klasörünü ve `index.html` içindeki `GEÇİCİ OYUN` yorumunun altındaki satırı sil.

- `yuz.js`: MakeHuman / MPFB2 taban yüzünden türetilen geometri (CC0 1.0)
- `cizim.js`: WebGL2 çizimi, `kil.js`: kıllar ve müşteriler, `alet.js`: aletlerin biçimi, `ses.js`: sesler, `oyun.js`: oyun ve arayüz
