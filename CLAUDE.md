# Bütçe Defteri

Emre & İrem'in ortak hane bütçesi. Telefonda ana ekrana eklenen tek sayfalık bir PWA.

## Yapı
- Tüm uygulama `index.html` içinde: CSS, HTML iskeleti ve tek bir IIFE içinde sade JS (çerçeve yok, derleme adımı yok).
- `manifest.json` + ikonlar (`favicon*`, `apple-touch-icon.png`, `icon-512.png`).
- `apps-script/sunucu.gs`: Apps Script projesindeki `Kod.gs`'in sonundaki sunucu katmanı (asıl okuma/yazma fonksiyonları — `readAll`, `writeConfig`, `getOrCreateSheet`, `sheetToObjects`, `clearDataRows` — yalnız Apps Script'te duruyor).
- Yayın: GitHub Pages, `main` dalının kökü → https://eatik16-stack.github.io/Butce-Defteri/ . `main`'e push = canlıya çıkış.
- Depo herkese açık (`eatik16-stack/Butce-Defteri`). Kişisel rakam, yedek JSON ya da sır commit edilmez.

## Veri ve sunucu
- Google Sheets ← Apps Script web uygulaması (`API_URL`). Proje adı "Bütçe Defteri"; her kod değişikliğinde Dağıt › Dağıtımları yönet › mevcut dağıtım › **Yeni sürüm** (yeni dağıtım değil, yoksa adres değişir).
- Aile şifresi: Apps Script `Komut Dosyası Özellikleri › APP_KEY`; istemcide her cihazın `localStorage`'ında. Koda ve depoya asla yazılmaz.
- Tüm istekler `POST`, gövde `{key, action, ...}`; `GET` her zaman `unauthorized`. Content-Type kasıtlı olarak verilmez (Apps Script preflight yanıtlamaz).
  - `load` → `{config, expenses, incomes, savings}`
  - `ops {ops:[...]}` → `add`/`update` `{type:'exp'|'inc'|'sav', entry}`, `delete {type, id}`, `config {config}`, `renameCategory {type, from, to}`. İdempotent: aynı `add` ikinci kez gelirse yok sayılır, olmayan kaydı silmek hata değildir.
  - `save` → tamamını üzerine yazar; yalnız "İçe Aktar" (yedekten geri yükleme) kullanır.
- Sayfalar: `Giderler` (id, tarih, tutar, kategori, aciklama, kim), `Gelirler` (id, tarih, tutar, aciklama, kategori, kim), `Birikimler` (id, tarih, miktar, arac, aciklama, kim), `PlanKategoriler` (kategori, planlanan, sabit=evet/hayır), `GelirKategorileri`, `GelirPlani`, `SabitGiderPlani`, `AyarlarGenel`. Tarih sütunu düz metin (`@`); sunucu Date gelen eski hücreleri İstanbul saatine göre `YYYY-MM-DD` yapar.
- Kayıt şekilleri: gider `{id:'e_…', date, amount, category, description, by}`, gelir `{id:'i_…', …}`, birikim `{id:'s_…', date, amount, instrument, description, by}`. `by` = kaydı giren (cihazda seçilen kişi).
- **Yayın sırası:** protokol değişirse önce Apps Script (geriye uyumlu tutarak), sonra `index.html`.

## İstemci senkronu
- `state.base` = sunucudan son gelen veri (cihazda `butceDefteri.cache` olarak saklanır, uygulama bununla anında açılır).
- Her değişiklik `queue()` ile bir işlem olarak `butceDefteri.outbox`'a yazılır, `recompute()` ile ekrana hemen yansır; `flush()` arka planda 40'lık paketlerle gönderir, hata olursa artan aralıkla tekrar dener. Sayfa kapansa da kuyruk kaybolmaz.
- `load()` açılışta, uygulamaya dönüldüğünde (30 sn'den eskiyse) ve 2 dk'da bir çalışır; başka kişinin yeni kayıtları için bildirim gösterir.
- `render()` tüm `#app`'i yeniden çizer; kayıt formu, sabitler taslağı, kategori taslağı ve arama durumu `state`'te tutulur ve odak geri yüklenir. Durumu `state`'te olmayan formlar (birikim hedefi, yedek kurlar) açıkken arka plan yenilemesi çizim yapmaz (`canAutoRender`).

## Ekranlar
- **Kayıt:** tek form (Gider/Gelir/Birikim); tutar önce, sık kullanılan kategoriler düğme olarak (son 90 güne göre), açıklama yazınca geçmişten kategori önerisi; Bugün/Dün. "Ayın sabitleri" kartı: sabit işaretli kategorilerden bu ay girilmeyenleri tek seferde kaydeder. "Kayıtlar": arama + tür/ay/kategori filtresi, toplamlar, düzenle (✎) ve sil.
- **Panel:** özet kartlar, ay sonu tahmini (değişken kalemler, günlük harcanabilir), kalem kalem bütçe (önce değişken, sonra sabit), Kategoriler düzenleyicisi (ad/limit/sabit, ekle/sil; ad değişince eski kayıtlar da taşınır), gelir-gider grafiği.
- **Birikim:** 1M hedef, aylık hedef takibi, portföy. Kurlar Truncgil Finans `v4/today.json`'dan (alış, 15 dk'da bir); alınamazsa `config.currentRates` (Yedek Kurlar).
- Başlıktaki kişi düğmesi cihazın kime ait olduğunu seçer; senkron hapı bekleyen işlem sayısını gösterir, dokununca yeniden dener.

## Kurallar
- `PLAN_OVERRIDES` — aya göre limit (`from`/`to` dahil). Kreş Kasım 2026'ya kadar 32.000, Mayıs 2027'den itibaren 0; Araba kredisi Nisan 2027'den itibaren 0. Kategori adına bağlıdır.
- `FIXED_DEFAULT` — Sheet'te `sabit` sütunu boş olan kategoriler için varsayılan.
- `APP_VERSION` her yayında artırılmalı (iOS ana ekran önbelleği için "Güncelle" çubuğu bunu karşılaştırır).

## Test
- Canlı `API_URL`'e yerelden bağlanmak gerçek veriyi değiştirir. Test için `API_URL`'i `/api`'ye çevirip yukarıdaki protokolü verinin JSON kopyası üzerinde taklit eden yerel bir sunucu kullan (gerçekçi olması için ~1,5 sn gecikme ekle).
- Apps Script tarafında okumayı şifresiz doğrulamak için editörde `loadAll_`'u çağıran geçici bir fonksiyon çalıştırılabilir (sonra silinmeli).
