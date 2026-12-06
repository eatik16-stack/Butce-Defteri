# Bütçe Defteri

Emre & İrem'in ortak hane bütçesi. Telefonda ana ekrana eklenen tek sayfalık bir PWA.

## Yapı
- Tüm uygulama `index.html` içinde: CSS, HTML iskeleti ve tek bir IIFE içinde sade JS (çerçeve yok, derleme adımı yok).
- `manifest.json` + ikonlar (`favicon*`, `apple-touch-icon.png`, `icon-512.png`).
- Yayın: GitHub Pages, `main` dalının kökü → https://eatik16-stack.github.io/Butce-Defteri/ . `main`'e push = canlıya çıkış.
- Depo herkese açık (`eatik16-stack/Butce-Defteri`). Kişisel rakam, yedek JSON ya da sır commit edilmez.

## Veri
- Arka uç: Google Apps Script web uygulaması (`API_URL`, index.html içinde) → Google Sheets. Asıl Apps Script kodu bu depoda yok; yalnız güvenlik yaması `apps-script/guvenlik-yamasi.gs` burada.
- Erişim aile şifresiyle (2026-12-06'dan itibaren):
  - Şifre Apps Script'te `Komut Dosyası Özellikleri › APP_KEY`; istemcide her cihazın `localStorage`'ında (`butceDefteri.key`). Koda ve depoya asla yazılmaz.
  - Tüm istekler `POST`, gövde `{key, action:'load'|'save', ...}`. `GET` her zaman `unauthorized` döner.
  - `load` → `{config, expenses, incomes, savings}`; `save` gövdesi aynı yapı, tamamını üzerine yazar. Content-Type kasıtlı olarak verilmez (Apps Script preflight yanıtlamaz).
  - Yanıt `{ok:false, error:'unauthorized'}` ise istemci şifre ekranına döner.
- **Yayın sırası kritik:** istemci ve sunucu protokolü birlikte değişirse önce Apps Script, sonra `index.html`. Yeni istemci eski sunucuya `POST action:'load'` gönderirse eski `doPost` bunu kayıt sanıp tabloyu ezebilir.
- `persistAll` sunucudan okuyamazsa yazmaz (eşin kayıtları silinmesin).
- Kayıt şekilleri: gider `{id:'e_…', date, amount, category, description, createdAt}`, gelir `{id:'i_…', …, category}`, birikim `{id:'s_…', date, amount, instrument, description}`.
- `config`: `categories[{name, planned}]`, `incomeCategories[]`, `savingsGoal`, `incomePlan[{month, amount}]`, `fixedExpensePlan[{month, amount}]`, `currentRates{gramAltin, usd, eur}`.
- Sheet'teki config koddaki `DEFAULT_CONFIG`'ten ayrışmış durumda; gerçek limitler Sheet'te. `DEFAULT_CONFIG` yalnız Sheet boşsa kullanılır.
- Kaydetmeden önce sunucudan yükleyip birleştirir (`mergeLists`: sunucu taban + bu oturumda eklenen − bu oturumda silinen), böylece iki telefon birbirini ezmez.
- Tarihler: Sheets ISO saat damgası döndürebiliyor; `normalizeDate`/`normalizeMonthKey` +3 saat (TR) kaydırıp `YYYY-MM-DD` yapar.

## Kategori değişiklikleri (migrasyon kalıbı)
Kategori eklemek/kaldırmak/birleştirmek için `DEFAULT_CONFIG`'i değiştirmek yetmez; Sheet'teki config'i `normalizeConfig` düzeltir:
- `REMOVED_CATEGORIES` — listeden çıkarır (eski kayıtlar "Diğer (tanımsız kategori)" altında görünür).
- `ADDED_CATEGORIES` — Sheet'te yoksa ekler.
- `LIMIT_FIXES` — limit hâlâ eski varsayılandaysa yenisine çeker.
- `CATEGORY_MERGES` — eski ad → yeni ad; geçmiş kayıtları da taşır.
- `PLAN_OVERRIDES` — aya göre limit (`from`/`to` dahil). Panel o ayın limitini `plannedFor()` ile alır; limiti 0 ve harcaması 0 olan kalem o ay gizlenir. Şu an: Kreş Kasım 2026'ya kadar 32.000, Mayıs 2027'den itibaren 0; Araba kredisi Nisan 2027'den itibaren 0 (son ödeme 3 Mart 2027).
- `FIXED_CATEGORY_NAMES` — Panel'de "Sabit Giderler" grubu ve Birikim hedefi hesabı (değişken = sabit olmayanların plan toplamı).
Değişiklik olursa yüklemeden sonra otomatik `persistAll()` ile Sheet'e geri yazılır.

## Ekranlar
- Kayıt: gider / gelir / birikim formları + son kayıt listeleri (giderlerde ilk 40).
- Panel: ay seçici, gelir-gider-kalan kartları, aşım uyarısı, haftalık/aylık/yıllık SVG grafik, kalem kalem bütçe (önce değişken, sonra sabit), Planı Düzenle.
- Birikim: 1M hedef ilerlemesi, aylık hedef (gelir − sabit plan − değişken bütçe) ve kümülatif takip, araç bazlı portföy (TL/altın/dolar/euro/hisse/fon).
- Kurlar: Truncgil Finans `v4/today.json` (anahtarsız, CORS açık), "alış" fiyatı; 15 dk'da bir / uygulamaya dönüldüğünde yenilenir, hata olursa 3 kez 20 sn arayla tekrar dener. Alınamazsa Sheet'teki `config.currentRates` (Yedek Kurlar) kullanılır. Canlı kur Sheet'e yazılmaz.

## Sürüm
- `APP_VERSION` (örn. `2026-09-26a`) her yayında artırılmalı. iOS ana ekran önbelleği için uygulama `index.html`'i no-store ile çekip sürüm farklıysa "Güncelle" çubuğu gösterir.

## Test
- Yerelde canlı `API_URL`'e bağlanmak gerçek veriyi değiştirir. Test için `API_URL`'i yerel bir sahte sunucuya (`/api`, yukarıdaki POST protokolü, verinin JSON kopyası) çevirmiş bir kopya kullan.
