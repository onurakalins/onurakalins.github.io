# Yaprak

Kurumsal karbon ayak izi, ürün karbon ayak izi ve CBAM hesaplayan masaüstü programı. "Yaprak" geçici addır.

## Çalıştırma

Node.js 22 veya üstü gerekir.

```bash
npm install
npm start
```

| Komut | Ne yapar |
| --- | --- |
| `npm test` | Hesap motorunun testleri |
| `npm run dev` | Arayüzü tarayıcıda açar. Sistem bağlantıları bu modda çalışmaz |
| `npm run build:web` | Tek dosyalık tarayıcı önizlemesi, `dist-web/index.html` |
| `npm run dist:win` | Windows kurulum dosyası, `release/`. Windows'ta çalıştırın. Linux'ta `wine` ister ve henüz denenemedi |
| `npm run dist:win-zip` | Kurulum gerektirmeyen Windows paketi. Linux'ta da üretilir |
| `npm run dist:mac`, `npm run dist:linux` | macOS ve Linux paketleri (denenmedi) |

Dosya imzasızdır, bu yüzden Windows ilk kurulumda SmartScreen uyarısı gösterir. Uyarıyı kaldırmak için kod imzalama sertifikası gerekir.

### Yeni sürüm yayımlama

1. `package.json` içindeki `version` değerini artırın ve `src/data/surumler.json` dosyasının başına değişiklikleri yazın. Bu metin programda ve GitHub sürüm sayfasında görünür.
2. Değişikliği `main` dalına alın. GitHub Actions (`.github/workflows/yaprak.yml`) kurulum dosyasını Windows'ta üretir, kurup güncellemeyi dener ve GitHub Releases'a koyar.

Kullanıcı menüden *Güncelleme* sayfasını açıp *Güncelle* düğmesine basar. Program yalnızca bu sayfa açılınca GitHub'a bağlanır, dosyanın SHA-512 özetini denetler, veriyi `yedek/surum-<eski sürüm>.json` olarak saklar, güncellenip yeniden açılır. Kurulumsuz (zip) kopya kendini güncelleyemez.

## Klasörler

- `src/engine`: hesaplar. Arayüzden bağımsızdır ve testleri `test/` altındadır
- `src/data`: emisyon faktörleri, hazır akışlar, kurgusal örnek şirket
- `src/ui`: ekranlar
- `electron`: dosya kaydı, parolalar, SAP MII bağlantısı, dışarıdan veri alma, PDF

## Veriler

Veri kullanıcının bilgisayarında durur ya da kendi Supabase projesine taşınır; o zaman bilgisayardaki dosya internetsiz çalışma içindir (aşağıda *Karbon verisi Supabase'de*). Windows'ta yer `%APPDATA%\Yaprak` klasörüdür. `veri.json` güncel veridir, `yedek/` son 14 günlük yedeği tutar. Bağlantı parolaları işletim sisteminin anahtarlığıyla şifrelenip `gizli.json` dosyasına yazılır.

## Kullanıcılar

İlk açılışta yönetici hesabı oluşturulur ve bir kez kurtarma kodu gösterilir. Yönetici, *Yönetim → Kullanıcılar* sayfasından kullanıcı açar. Üç yetki vardır: *Yönetici*, *Kullanıcı* ve *İzleyici*. İzleyici verileri görür ve rapor alır, kayıt değiştiremez; bu kısıt arayüzdedir, veri dosyasını korumaz. Kullanıcı, Yönetim dışındaki bütün sayfaları kullanır ve geçici şifresini ilk girişte değiştirir.

- Hesaplar `kullanicilar.json` dosyasındadır (`electron/auth.cjs`). Şifreler scrypt özetiyle saklanır, geri okunamaz.
- Beş yanlış denemeden sonra giriş, her denemede uzayarak en çok 15 dakika bekletilir.
- Giriş yapılmadan yalnızca arka planda veri çekme çalışır. Pencere arka plana geçince oturum kapanır.
- Hesaplar bilgisayara özeldir. Giriş programı korur, `veri.json` dosyasını şifrelemez: Windows hesabına erişen biri dosyayı okuyabilir ya da hesap dosyasını silebilir.

### E-posta doğrulama

Kodları göndermek için yönetici *Yönetim → E-posta ayarları* sayfasında bir posta hesabı tanıtır (`electron/mail.cjs`, nodemailer). Programın kendi posta sunucusu ya da gömülü anahtarı yoktur.

- **Gmail:** Google hesabında iki adımlı doğrulama açılır ve uygulama şifresi oluşturulur. Asıl hesap şifresi çalışmaz.
- **Microsoft 365 ve şirket sunucusu:** SMTP gönderiminin açık olması gerekir.
- Ayar `eposta.json` dosyasına yazılır, şifre `gizli.json` içinde işletim sistemi korumasıyla şifrelenir.
- Kod 6 hanelidir, 10 dakika geçerlidir, beş yanlışta biter ve yalnızca bellekte durur. Bir hesaba saatte en çok 6 kod gider.
- Şifre yenileme kodu yalnızca hesapta kayıtlı adrese gider, kod girilince o adres de doğrulanmış sayılır. Girişte kod sorma isteğe bağlıdır, açıkken adresini doğrulamayan kullanıcı programa giremez; posta gönderilemezse yönetici kurtarma koduyla girer.
- `test/smtp.mjs` denemeler için dışarı posta göndermeyen küçük bir sunucudur.

### İşlem günlüğü

- `src/engine/gunluk.ts` iki veri durumunu karşılaştırıp okunur satırlar üretir. Ekranlar ayrıca bir şey yazmaz; yalnızca aktarımın kaynağını bildirir.
- `electron/gunluk.cjs` satırları `gunluk.jsonl` dosyasına ekler. Her satır bir öncekinin SHA-256 özetini taşır, son satırın numarası ve özeti `gunluk-son.json` dosyasındadır.
- Yazılan alan beş saniye ara verilince kesinleşir. O ana kadarki hali `gunluk-taslak.json` dosyasında durur.
- 20 kayıttan fazlası birden eklenir ya da silinirse tek satırda toplamlarıyla yazılır. Değiştirilen kayıtlar her zaman tek tek yazılır.
- `electron/hesap-gunlugu.cjs` giriş, çıkış ve hesap işlemlerini yazar. Bu satırlar yalnızca yöneticilere gösterilir. Başarısız girişler yazılmaz, çünkü kullanıcı adı alanına yanlışlıkla şifre yazılmış olabilir.
- Zincir gizli anahtar kullanmaz. Dosyaları bilen biri bütün zinciri baştan hesaplayabilir; buna karşı Excel çıktısındaki son satır özeti sonradan karşılaştırılabilir.

### Hesaplar Supabase'de

İstenirse hesaplar bir Supabase projesine taşınır. Karbon verisinin yeri bundan bağımsızdır.

Şifre, oturum, e-posta doğrulama ve postalar Supabase Auth'tadır (`auth.users`). `yaprak.profiller` tablosu yalnızca Auth'ta olmayanları tutar: kullanıcı adı, yetki, geçici şifre ve deneme sayaçları. `yaprak-hesap` işlevi programın isteklerini Auth'a çevirir ve program kurallarını uygular; anahtarlar bilgisayara inmez.

1. `supabase/migrations` içindeki SQL uygulanır ve `supabase/functions/yaprak-hesap` işlevi JWT denetimi kapalı olarak yüklenir (`verify_jwt: false`, kimliği işlev kendisi denetler).
2. SQL Editor'de `select yaprak.kurulum_kodu();` çalıştırılır. Kod 24 saat geçerlidir ve hesap yokken bir kez kullanılır.
3. Yönetici *Yönetim → Hesapların yeri* sayfasına proje adresini ve kodu yazar.
4. Diğer bilgisayarlar ilk ekrandaki *Hesaplarım Supabase'de* seçeneğiyle aynı adrese bağlanır.

- Proje adresi programa gömülmez. Tablolar `yaprak` şemasındadır, Data API'ye ve `anon`, `authenticated` rollerine kapalıdır.
- Kurallar `electron/auth-core.cjs` dosyasındadır; `npm run supabase` aynı kodu işlev klasörüne çevirir.
- Supabase Auth'tan önce açılmış hesaplar ilk istekte Auth'a geçer. Eski şifre özeti ilk doğru girişte denetlenir, şifre Auth'a yazılır ve özet silinir.
- E-postası olmayan kullanıcıya Auth'ta posta gitmeyen `<kullanıcı>@yaprak.invalid` adresi yazılır.
- Oturum 12 saat geçerlidir. Program beş dakikada bir hesabın hâlâ açık olduğuna bakar.
- İnternetsiz giriş için şifre özeti `supabase-onbellek.json` dosyasında 14 gün tutulur; girişte kod sorma açıkken tutulmaz.

#### Supabase Auth postaları

- Posta hesabı Supabase panelinde tanımlanır: *Authentication → Emails → SMTP Settings*. Supabase'in kendi postası yalnızca proje ekibine gider ve kod içermez.
- Şablonlar `supabase/sablonlar.mjs` dosyasından üretilir, HTML halleri `supabase/sablonlar/` klasöründedir. Ücretsiz planda şablon değiştirmek için önce SMTP tanımlanır.
- `authConfig()` Management API'ye gönderilecek ayarı verir: konular, şablonlar, 6 haneli ve 10 dakikalık kod, kapalı dış kayıt. Şablonlar panelden elle yapıştırılırsa kod süresi de 600 saniye yapılmalıdır.

#### Hesapları gerçek Supabase Auth ile denemek

`test/bulut.test.ts` varsayılan olarak `test/sahte-auth.ts` ile çalışır. Aynı testler yerel bir Supabase Auth ve Postgres ile de çalışır: `AUTH_URL`, `AUTH_ANON`, `AUTH_SERVICE`, `PG_URL` ve gelen postaların yazıldığı `AUTH_MAILS` (satır başına bir JSON metni) verilir. Testler bu veritabanındaki hesapları siler, yalnızca deneme veritabanında çalıştırın.

## Ana veri

Tesis, ürün, malzeme, sayaç, ekipman ve tedarikçi kayıtları *Ana veri kayıtları* ekranındadır (`src/engine/master.ts`, `src/ui/pages/Master.tsx`). Emisyon faktörleri aynı menü grubundadır.

- Malzemeye bir faktör bağlanır. Ürün ayak izi satırları ve faaliyet aktarımı malzeme koduyla bu faktörü bulur. Birimler çevrilemiyorsa (adet, kg) malzemeye dönüşüm girilir.
- Malzemenin faktörü değişince ürün ayak izleri hemen değişir. Önceki faaliyet kayıtları kendi faktörünü korur.
- Sayaç etiketi okumalarla birebir karşılaştırılır. Ana veride olmayan etiketler Sayaçlar sekmesinde listelenir.
- Excel'den alma koda göre günceller ya da ekler, boş hücre var olan değeri silmez. SAP başlıkları (MATNR, MAKTX, MEINS, WERKS, LIFNR, ARBPL) kendiliğinden eşlenir.
- Kullanımdaki kayıt silinmez.

### Emisyon faktörü paketleri

*Emisyon faktörleri* ekranı üç bölümdür: Faktörler, Paketler, Eşleme (`src/engine/pack.ts`, `src/ui/pages/Packs.tsx`, `src/ui/pages/FactorMap.tsx`).

- **Paket yükleme:** `.xlsx` ve `.csv`. Faktör sayfası ve sütunlar tanınır, tanınmayan elle seçilir. DESNZ/DEFRA düz dosyası ayarsız okunur: gaz kırılımı satırları ve boş değerler atlanır, `kWh (Net CV)` gibi birimler ayrıştırılır. İstenmeyen gruplar çıkarılabilir.
- **Kapsam 1 türü** (sabit yanma, hareketli yanma, proses, kaçak) grup adından okunur, bulunamazsa hesap türünden (`src/engine/kapsam.ts`). Faaliyet verileri ekranı bu türler ve 15 Kapsam 3 kategorisiyle açılır.
- **Birim değer** kapsam tablosunda ve Excel özetinde yazar (`Line.unitKg`), konsolidasyon payı ayrı gösterilir. 100'ün altındaki değerler altı basamağa kadar açılır, çünkü ekrandaki miktar × birim değer ekrandaki toplamı vermelidir; test bunu her satırda denetler.
- **Kapsam 3 kategorisi** sütunu yoksa grup adından tahmin edilir, bulunamayanlar için varsayılan yazılır ve sayısı gösterilir.
- **Sürüm:** Aynı paketi güncellemek faktör kodunu eşler, değeri geçmiş hesaplarda da değiştirir. Yeni yıl için yeni paket açılır; önceki yılın kayıtları eski pakette kalır.
- **Eşleme:** Malzeme, ürün kalemi ve seçili yılın faaliyetleri pakete bağlanır. Öneri sırası: önceki paketteki aynı kod, malzeme koduyla aynı faktör kodu, aynı ad, benzer ad. Benzer ad öneri olarak gelir, işaretli gelmez.
- Birim değişirse miktar çevrilir. Çevrilemeyen birimde malzemeye dönüşüm girilir.
- Faaliyet eşlemesi, o yılın enerji akışlarını ve kayıtlı aktarım eşlemelerini de değiştirir. Yalnızca aynı kapsamdaki faktör seçilebilir.
- Malzeme listesinde *Emisyon faktörü* sütununa ad yerine faktör kodu yazılabilir. Kod birden çok pakette varsa en yeni yıl seçilir.
- Paket değerleri toplam CO₂e olarak alınır. Yakıtta enerji içeriği (GJ/birim) verilmezse kayıt GRI enerji toplamına girmez, program uyarır.
- Faktörü kullanılan paket silinmez.

### SAP'den ana veri

Bağlantı formunda *Ne gelecek?* alanından bir ana veri türü seçilir. Takvim ve arka plan çalışması tüketim verisiyle aynıdır.

- Malzeme, ürün ve tedarikçi için S/4HANA'nın standart OData adresi hazır gelir (`API_PRODUCT_SRV/A_Product`, `API_BUSINESS_PARTNER/A_Supplier`). Alan adları sürüme göre değişebilir, `$metadata` ile doğrulayın. Diğer türlerde kendi servisinizi ya da MII sorgunuzu yazın.
- Eşlenen alanlarda SAP geçerlidir. Emisyon faktörü gibi eşlenmeyen alanlara dokunulmaz. SAP'de olmayan kayıt silinmez.
- Kullanılan kaydın birimi, kütlesi, payı ya da tesisi değişirse çekme onaya düşer. Tek tek hatalı satırlar atlanır ve bildirilir.
- Aynı saatte önce tesis ve tedarikçi, sonra diğer ana veri, en son tüketim çekilir.

OData listeleri sayfa sayfa gelir (`__next`, `@odata.nextLink`). Program bütün sayfaları birleştirir, biri alınamazsa ya da sunucunun bildirdiği sayı tutmazsa hiçbirini yazmaz. Sayfa bağlantısı başka bir sunucuyu gösterse de istek yalnızca tanımlı sunucuya gider.

## Sevkiyatlar

Gelen, giden ve tesisler arası taşımalar `state.shipments` listesindedir; araç tipi, nakliyeci ve güzergâh ana veridir. Hesap `src/engine/tasima.ts`, ekran `src/ui/pages/Shipments.tsx`.

- Sevkiyat faaliyet kaydına kopyalanmaz. `computeRows` satırlarını sevkiyatlardan her seferinde türetir, bu yüzden pano, GRI raporu ve sevkiyat ekranı aynı tutarı gösterir.
- Kapsamı kullanıcı seçmez. Gelen, tesisler arası ve navlununu kuruluşun ödediği giden sevkiyat Kapsam 3 kategori 4, navlununu müşterinin ödediği kategori 9'dur. Kendi aracın yakıtı araç yakıtı listesinde ya da faaliyet verilerinde sayılır, sevkiyatta yalnızca bilgi olarak durur ve toplanmaz.
- Hesabın sırası: seferde harcanan yakıt, aracın aylık yakıtından pay, nakliyecinin verdiği değer, araç tipi ortalaması (t.km × faktör).
- Hazır araç tipleri `src/data/araclar.ts` dosyasındadır: DEFRA/DESNZ 2026 "Freighting goods" (yakma) ve "WTT- delivery vehs & freight" (yakıtın üretimi). GRI toplamına yalnızca yakma girer; yakıt üretimi dahil değer ISO 14083'ün istediği sınırdır ve ayrı sütunda durur. Program ISO 14083 uygunluğu iddia etmez.
- Mesafe güzergâhtadır. Sevkiyatta yazılan yeni güzergâh ana veriye `G-001` biçiminde eklenir.
- Excel'de aynı numaralı satırlar tek sevkiyatın ayaklarıdır. Var olan numara güncellenir. SAP sütun adları (TKNUM, WADAT_IST, BTGEW, ROUTE, VSART, INCO1) tanınır.

### Araçlar ve yakıt

- Plakalı araçlar `state.trucks`, aylık yakıtları `state.fuelLogs` listesindedir. Hesap `src/engine/arac.ts`, plaka yazımı `src/engine/plaka.ts`, ekran `src/ui/pages/Fleet.tsx`, süzülebilen liste `src/ui/Alv.tsx`.
- Kapsamı sahiplik belirler (`ownerOf`, `fuelPlan`). Öz mal ve kiralık: litre × faktör, Kapsam 1 (elektrikte Kapsam 2). Nakliyeci: Kapsam 3, kategori 4 ya da 9. Nakliyecinin mazotunu kuruluş alıyorsa litreler Kapsam 3'te sayılır. Kiralık aracın Kapsam 1 olması operasyonel kontrol yaklaşımı içindir, başka yaklaşımda program uyarır.
- Sahiplik önce araç listesinden, sonra sevkiyattaki nakliyeciden gelir. İkisi de yoksa plaka bekler, yakıtı ve seferi toplama girmez (`unknownPlates`). Yakıt kartında geçmek tek başına sahiplik sayılmaz.
- Aylık yakıt, aracın o ayki seferlerine t.km oranında dağıtılır. Kendi yakıtı ölçülen sefer önce düşülür. Nakliyeciye verilen yakıtın sefere bağlanamayan kısmı kendi satırında Kapsam 3'e girer.
- Sahiplik yeni bir başlangıç tarihiyle değişirse eski dönem `Truck.past` içinde saklanır, geçmiş aylar değişmez.
- SAP ve API alanları: araç için `plaka, sahiplik, yakit, baslangic, bitis`; yakıt için `plaka, donem, yakitTuru, litre, km`. Kaynağın kendi kodları (01, OWN) eşleme ekranında bir kez tanıtılır ve bağlantıda saklanır (`masterFixed`, `=alan:kod`).

### Taşıma özeti

- `freightSummary` (`src/engine/tasimaOzet.ts`) sevkiyatları aya, güzergâha, nakliyeciye, taşıma yoluna ve hesabın dayanağına göre toplar. Dökümlerin her biri Kapsam 3'ün 4. ve 9. kategorilerindeki sevkiyat toplamına eşittir, test bunu denetler.
- Ürün ayak izinde taşıma gerçek sevkiyatlardan gelir (`src/engine/tasimaUrun.ts`). Gelen yük malzemesinin ton başına değeriyle reçeteye, giden yük ürünün kendi sevkiyatlarının ton başına değeriyle dağıtıma yazılır. Kendi araçlar dahildir, ortaklık payı uygulanmaz.
- Sevkiyat olan aşamada reçetedeki taşıma satırları sayılmaz. Malzemelerin yalnızca bir kısmının sevkiyatı varsa reçete, kalan ağırlık payı kadar sayılır. Tedarikçinin değeri nakliyeyi içeriyorsa o yük sıfır yazılır.
- Kendi araçlar toplamda yoktur; kutu işaretlenirse yalnızca dökümlere girer.
- Güzergâh, nakliyeci ve araç tipleri ana veridir ama menüde Taşıma bölümünde durur (`FREIGHT_KINDS`).

### Güzergâh haritası

- `src/engine/harita.ts` güzergâhın iki ucunu yer adından bulur (`findPlace`), çizgiyi hazırlar (`routeMap`). Ekran: `src/ui/pages/RoutesMap.tsx`, harita: `src/ui/charts/WorldMap.tsx`. Dışarıya istek gitmez.
- Elle düzeltilen konum `Route.originAt` ve `destinationAt` alanlarında, Supabase'de `guzergahlar` tablosunun `nereden_boylam`, `nereden_enlem`, `nereye_boylam`, `nereye_enlem` sütunlarında durur. Boşsa konum addan bulunur.
- Harita emisyon hesabını değiştirmez. Kara, demir ve hava yolu iki yeri birleştirir; deniz hattı çeyrek derecelik deniz ızgarasında en kısa yoldur (`seaPath`), denizcilikte kullanılmaz.

**Harita verisi.** `src/data/harita.json` ve `src/data/yerler.json` dosyalarını `node tools/harita.mjs <klasör>` üretir. Kaynaklar: Natural Earth 1:10m (kamu malı, ülke sınırları Türkiye'nin görüşüne göre olan `ne_10m_admin_0_countries_tur`) ve GeoNames (CC BY 4.0, npm `all-the-cities` ile `cities.json`). Klasörde `dunya.topo.json` (mapshaper ile `ulke` ve `il` katmanları, Web Mercator, sadeleştirilmiş), `yer.json`, `liman.json`, `admin1.json` ve `all-the-cities/` bulunur.

### SAP'den sevkiyat

- Bağlantıda "Ne gelecek?" alanı Sevkiyatlar olur (`Connection.ships`). Program S/4HANA'nın standart servis adresini yazar: `API_OUTBOUND_DELIVERY_SRV/A_OutbDeliveryHeader` ve `API_INBOUND_DELIVERY_SRV/A_InbDeliveryHeader`. Yalnızca mal hareketi yapılmış teslimatlar istenir. Alan adları SAP'nin yayımladığı SDK paketinden alındı, gerçek bir S/4HANA'da denenmedi. Transportation Management ve ECC için hazır adres yoktur, kuruluşun OData ya da MII sorgusu yazılır.
- `explode` teslimatın kalemlerini satıra açar. Başlıktaki ağırlık kalem sayısı kadar katlanmaz.
- Teslimatta mesafe yoktur. Güzergâh kodu ana veride aranır, bulunmazsa eşleme ekranında bir kez sorulur ve ana veriye SAP koduyla yazılır.
- Bağlantı yalnızca kendi getirdiği sevkiyatı günceller (`Shipment.conn`, `sevkiyatlar.baglanti_id`). Kaynakta sütunu olmayan alanlarda programda girilen değer kalır.
- `decideShipments` otomatik çekmeye karar verir. Eksik satır tek başına bekler. Silinen sevkiyat, %50'den büyük ağırlık ya da mesafe farkı, eksik sütun ve satır sınırı paketi bütünüyle durdurur.

## Diller

Program Türkçe ve İngilizce çalışır. Kodda ve kayıtlı veride bütün metin Türkçe durur; ekran dili İngilizceyse metin yalnızca gösterilirken çevrilir (`src/dil/jsx-runtime.ts`), veri ve hesap değişmez.

- Sözlük `src/dil/en.json` dosyasındadır: `"Türkçe metin": "English text"`. `{}` ya da `{0}` değişen yer, `{#}` yalnızca sayı, `<0>` metnin içindeki öğedir.
- Yeni bir metin yazınca sözlüğe de ekleyin. Eksikleri görmek için geliştirici araçlarında `localStorage.setItem('yaprak-dil-denetim', '1')` yazıp sayfayı yenileyin, gezdikten sonra `eksikCeviri` kümesine bakın.
- Sayı, yüzde ve tarih `loc()` ile dilin biçimini alır. Kullanıcının yazdığı açıklamalar çevrilmez; adı sözlükteki bir sözcükle aynı olan kayıt İngilizce ekranda çevrilmiş görünür.
- GRI ve ISO 14064-1 sayfalarındaki *Rapor dili* yalnızca o sayfada geçerlidir.

## Veri kontrolü ve yıl onayı

*Veri kontrolü* sayfası (`src/engine/guven.ts`) raporlama yılının kayıtlarını her değişiklikte denetler.

- **Düzeltin:** faktörü ya da tesisi bulunamayan, çift, eksi miktarlı, gelecek aya yazılmış kayıt; hesaplanamayan sevkiyat; sahipliği belli olmayan araç; yurt dışındaki tesiste Türkiye şebeke faktörü; hiç elektrik kaydı olmaması.
- **Bakın:** ortanca ayın dört katından büyük ya da dörtte birinden küçük miktar, en az üç ayı dolu kaynağın boş ayı, doğrulanmamış faktör, elle girilmiş belgesiz kayıt, süresi dolan tedarikçi belgesi.
- **Açıklayın:** gerekçesi yazılmamış kategori, eski faktör, seçilmemiş veri türü, girilmemiş belirsizlik.

Program miktarın faturayla aynı olduğunu bilemez; bu sayfa yalnızca verinin içindeki çelişkileri bulur.

**Yıl onayı.** Açık "Düzeltin" maddesi yokken yönetici yılı onaylar. Kapsam toplamları, kaynak başına birim değer ve bütün satırların SHA-256 özeti `gri.notes` içinde `kilit <yıl>` anahtarıyla saklanır, Supabase'e de gider. Onaylı yılın faaliyet, okuma, araç yakıtı ve sevkiyat kayıtları `update()` içinde korunur; faktör, GWP ve tesis payı değişebilir ama fark gösterilir. Yedekten açma ve verinin tamamını silme kilidi dinlemez, ikisini de yalnızca yönetici yapar. Özet gizli anahtar içermez: bilerek yapılan müdahaleyi kanıtlamaz, istemeden ya da haberi olmadan yapılan değişikliği gösterir.

**Belirsizlik.** IPCC 2006, cilt 1, bölüm 3, hata yayılımı (yaklaşım 1). Oranları kuruluş girer, program değer önermez.

## Dışarıdan veri

- **Excel:** Sütunlar bir kez eşlenir, aynı düzendeki sonraki dosyada eşleme hatırlanır.
- **Şablonlar:** On beş verinin her biri için boş şablon var (`src/engine/sablon.ts`). Sütunlar ve örnekler `MASTER`, `SHIP_FIELDS` ve `FIELDS` tanımlarından üretilir, alan eklenince şablon da değişir. İlk sayfa doldurulur, "Nasıl doldurulur" sayfası ve gizli liste sayfası içe alınmaz. Yüklenen dosyanın türü önce sayfa adından anlaşılır.
- **SAP MII, OData, REST:** Program adresten XML veya JSON çeker, elle ya da takvimle.
- **Gönderim:** Dış sistem `http://<bilgisayar>:47820/api/v1/ingest/<bağlantı kimliği>` adresine `Authorization: Bearer <anahtar>` başlığıyla POST yapar. Kapalı gelir, *Sistem bağlantıları* ekranından açılır. Gelen veri onaylanana kadar gelen kutusunda bekler.

### Örnek şirket
Program boşken *Ana sayfa* (ilk kurulumda karşılama ekranı) örnek şirketi önerir. Kurgusal Örnek Alüminyum A.Ş.'nin 2026 verisi `deneme-sunucusu/ornek.json` dosyasındadır; `electron/ornek.cjs` bunu programın içinde, yalnızca `127.0.0.1` üzerinden SAP OData gibi sunar.

- *Örnek süreç* sayfası sırayla yürütür: ana veri, on iki ay, tedarikçi formu ve API, onay, enerji akışı, reçete ve CBAM, beklenen sonuçla karşılaştırma. İnternetsiz de tamamlanır.
- Adımlar gerçek aktarım ve onay kodunu kullanır (`src/data/ornek.ts`). `test/ornek.test.ts` toplamları ayrı bir hesapla denetler.

### Karbon verisi Supabase'de
*Yönetim → Veritabanı* sayfası veriyi projenin `public` şemasındaki 24 ilişkili tabloya taşır. Taşındıktan sonra asıl veri oradadır. Yönetici taşıyana kadar hiçbir şey gönderilmez. İnternet formunun bağlantısını kullanır; `supabase/migrations` uygulanır, `supabase/functions/yaprak-veri` işlevi `verify_jwt: false` ile yüklenir.

- **Okuma:** Program açılışta, girişte ve her ekrandaki *Yenile* düğmesiyle bütün tabloları yeniden okur. Panelde değiştirilen miktar, ad ya da faktör böyle gelir; emisyonlar yeniden hesaplanıp tabloya yazılır.
- **Yazma:** Değişiklikler birkaç saniye içinde gider. Yalnızca değişen sütunlar yazılır; iki bilgisayar aynı kaydın farklı alanlarını değiştirirse ikisi de kalır, aynı alanda son yazan geçerlidir. Silinen kayıt geri gelmez.
- **İnternet yokken** program çalışmayı sürdürür, bekleyen değişiklikler sonra yazılır. Son eşitlenen satırlar `supabase-<şirket>.json` dosyasındadır.
- Bağlanan her bilgisayar projedeki şirketlerden birini açar. Şirketin kimliği `veri.json` içindeki `sirket` alanıdır: yedekten ya da örnekten açılan başka bir veri eski şirketin satırlarına yazılmaz.
- Otomatik çekmeyi yalnızca takvimi kuran bilgisayar yapar. Şifreler ve adresteki anahtarlar tablolara yazılmaz, hesap işlemleri de `islem_gunlugu` tablosuna gitmez.
- Satır güvenliği açık, Data API yetkileri kapalıdır: tabloları yalnızca projeye girebilenler ve doğrudan veritabanı bağlantısı olanlar okur. Aynı tablolar `yaprak` şemasında görünüm olarak da durur. `yillik_emisyonlar` ve `aylik_emisyonlar` hazır özetlerdir.
- Sütunların iki yönlü karşılığı `src/engine/veritabani.ts`, eşitleme `src/esitleme.ts` dosyasındadır; tabloyla birlikte değiştirilmelidir. Hesaplanan sütunlar (`COMPUTED`) programa alınmaz.

### SAP olmadan deneme

`deneme-sunucusu/` klasöründe uydurma veri veren küçük bir sunucu vardır. Yalnızca `127.0.0.1` üzerinden erişilir. `deneme-sunucusu-ag.cmd` (ya da `ag` parametresi) aynı ağdaki cihazlara da açar.

- Windows paketi: dosyaları `Yaprak.exe` yanına koyup `deneme-sunucusu.cmd` dosyasını açın. Node.js gerekmez.
- Geliştirme: `node deneme-sunucusu/deneme-sunucusu.cjs [ag] [port]`
- Aylık veri 2026'nın on iki ayıdır: tüketim `ZENERJI_SRV/TuketimSet` ya da `Enerji/Sorgu/TuketimAylik`, sayaç okuması `OkumaSet` ya da `SayacAylik`, üretim `UretimSet` ya da `Uretim/Sorgu/UretimAylik`. MII'de `RowCount=5000` yazın.
- `ZMANYEZIT_SRV` manyezit ve refrakter üreticisi örneğidir (`manyezit.cjs`): üç tesis, ana veri ve 2026'nın aylık tüketimi, okuması, üretimi. Miktarlar üretimden birim tüketimle hesaplanır, hepsi uydurmadır.
- Ürün, malzeme, sayaç, ekipman ve tedarikçi için 10'ar kayıt `ZANAVERI_SRV/UrunSet` gibi OData, `AnaVeri/Urunler` gibi MII adreslerinden gelir. `A_Product` ve `A_Supplier` da yanıt verir. Tam liste pencerede ve tarayıcıda yazar. Kullanıcı adı ve parola seçilirse parola `deneme`, başka parola 401 döner.
- 50000 portu doluysa 48500 ya da 18500 kullanılır, adres pencerede yazar.

### Tedarikçi internet formu
Tedarikçi, `form/` klasöründeki sayfayı (GitHub Pages) kendisine özel bağlantıyla açıp doldurur. Cevap Supabase'de bekler, program beş dakikada bir alır.

1. `supabase/migrations` uygulanır, `supabase/functions/yaprak-form` işlevi `verify_jwt: false` ile yüklenir.
2. SQL Editor'de `select yaprak.form_kodu();` çalıştırılır, çıkan kod *Tedarikçi verisi → İnternet formunu bağla* penceresine yazılır.

- Form ve cevap AES-256-GCM ile şifrelenir. Anahtar bağlantının `#` işaretinden sonraki bölümünden çıkar ve sunucuya gitmez; Supabase'de yalnızca şifreli metin, kimlik ve tarihler durur.
- Program cevabı diske yazdıktan sonra sunucudaki içerik silinir. Cevaplanmayan form son gününde silinir.
- Gönderilen formlar `formlar.json` dosyasında, bağlantı anahtarları işletim sisteminin anahtarlığında durur. Yedeğe girmezler.
- Denemek için `YAPRAK_FORM` ortam değişkeniyle sayfanın adresi değiştirilebilir.

### Tedarikçi API'si
Tedarikçinin sistemi değerleri `yaprak-tedarikci` işlevine gönderir, kılavuzu `form/api/` sayfasındadır. İnternet formunun bağlantısını kullanır, ek kurulum istemez; işlev `verify_jwt: false` ile yüklenir.

- Her tedarikçinin kendi anahtarı vardır. Anahtar işletim sisteminin anahtarlığında durur, veritabanına yazılmaz.
- İşlev gelen veriyi istek sırasında denetler, anahtardan çıkan şifreyle kapatıp bekletir. Program beş dakikada bir alır, sonra içerik silinir.
- Aynı veri arka arkaya gelirse bir kez kaydedilir. Bir anahtar saatte en çok 60 gönderim yapabilir.

### Otomatik çekme

Bağlantı formunda saatlik, günlük, haftalık veya aylık takvim seçilir. Program açıkken ya da arka plandayken çalışır, tamamen kapalıyken kaçırılan çekme açılışta bir kez yapılır.

- `{baslangic}` ve `{bitis}` parametrelerde ve adreste doldurulur. MII'de `AA/GG/YYYY SS:DD:SN` yazılır, başka biçim için `{baslangic:yyyy-MM-dd}` kullanın.
- Sorgu, aralıktaki ayların tamamını döndürmelidir. Aynı ayın satırları toplanır ve bağlantının o aya ait eski kaydının yerine geçer.
- Elle veya Excel'den girilen kayda dokunulmaz. Elle düzeltilen kayıt bağlantıdan kopar.
- Şu durumlarda hiçbir şey yazılmaz, paket gelen kutusunda onay bekler: eşlenmemiş ya da okunamayan satır, eksik sütun, bitmiş ayda %50'den büyük fark, kaynaktan kalkmış kayıt, satır sınırına dayanan yanıt, üretim miktarı.
- 401, 403 ve oturum açma sayfasında çekme durur, çünkü yinelenen deneme SAP hesabını kilitleyebilir. Diğer hatalarda 15 dakikadan başlayan aralıklarla yeniden denenir.

Kod: `src/engine/sync.ts` (kurallar), `src/scheduler.ts` (zamanlayıcı).

### Arka planda çalışma

Otomatik çekme veya veri alma ucu açıksa pencereyi kapatmak programı durdurmaz, bildirim alanına indirir. Simgeye sağ tıklayıp *Tamamen kapat* seçilince durur. İsteğe bağlı oturum açılışı ayarı programı `--arka-planda` ile gizli başlatır, yalnızca Windows ve macOS paketinde kullanılabilir. Ayarlar `arkaplan.json` dosyasındadır.

Yeni sürüme geçerken önce programı tamamen kapatın, yoksa Windows açık dosyaların üzerine yazdırmaz.

## Hesap ve kaynaklar

- ISO 14064-1 sekmesi (`src/engine/iso.ts`) aynı satırları GHG Protokolü kategorisi üzerinden altı ISO kategorisine dizer: Kapsam 1 → 1, Kapsam 2 → 2, Kapsam 3.4, 3.6, 3.7, 3.9 → 3, 3.1, 3.2, 3.3, 3.5, 3.8 → 4, 3.10 – 3.15 → 5, kategorisi belirlenmemiş → 6. Eşleme yaygın uygulamaya dayanır, standardın metninden doğrulanmadı. Önemlilik, veri türü ve metinler `gri.notes` içinde `iso …` anahtarlarıyla durur, veritabanı şeması değişmez. Program ISO uygunluğu iddia etmez.
- Rapor GRI 102 (İklim Değişikliği 2025) ve GRI 103 (Enerji 2025) bildirimlerine göre düzenlenir. GRI emisyon faktörü yayımlamaz, kullanılan faktörlerin kaynağının açıklanmasını ister.
- Yakıtlar: IPCC 2006 Kılavuzu.
- Malzeme, taşıma, atık, seyahat: [UK DESNZ dönüşüm faktörleri 2026](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026), düz dosya sürüm 1.2. Birleşik Krallık ortalamalarıdır.
- Türkiye elektriği: [ETKB bilgi formu](https://enerji.gov.tr/evced-cevre-ve-iklim-elektrik-uretim-tuketim-emisyon-faktorleri), 2024 yılı. Dağıtım 0,462, iletim 0,433 t CO₂e/MWh.
- Satın alınan ısı: %90 verimli doğal gaz kazanından türetildi, programda "Doğrulanmalı" görünür. Tedarikçinizin değerini girin.
- CBAM: (AB) 2025/2547 sayılı Uygulama Tüzüğü'nün yöntemi. Çıktı bir özettir, Komisyon'un resmi rapor şablonunun ve doğrulayıcı raporunun yerine geçmez.
- CBAM raporu İngilizce ve Türkçe alınır. Metinler `src/engine/cbamText.ts` içindedir. Mal, rota ve öncül adlarının İngilizcesini kullanıcı girer.
- CBAM varsayılan değerleri programda yoktur, kullanıcı kaynağından girer.

Resmi bir raporda kullanmadan önce faktörleri *Emisyon faktörleri* ekranında kendi kaynağınızla karşılaştırın.
