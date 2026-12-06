/**
 * Bütçe Defteri — Apps Script güvenlik yaması (2026-12-06)
 *
 * Bu dosya Apps Script projesine AYRI bir dosya olarak eklenir (Dosyalar › + › Komut dosyası).
 * Mevcut koda dokunmadan önce iki fonksiyonun adı değiştirilir:
 *     function doGet(e)   →  function _doGetOrig(e)
 *     function doPost(e)  →  function _doPostOrig(e)
 * Şifre koda yazılmaz: Proje Ayarları › Komut Dosyası Özellikleri › APP_KEY = <aile şifresi>
 *
 * Bundan sonra:
 *  - GET istekleri hiçbir veri döndürmez (eski, herkese açık okuma kapanır).
 *  - POST istekleri { key, action:'load'|'save', ... } gövdesiyle gelir; şifre tutmazsa reddedilir.
 */

function doGet(e) {
  return guvenlikJson_({ ok: false, error: 'unauthorized' });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (err) {
    return guvenlikJson_({ ok: false, error: 'bad_request' });
  }

  var beklenen = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  if (!beklenen) {
    return guvenlikJson_({ ok: false, error: 'APP_KEY ayarlanmamış' });
  }
  if (!body || typeof body.key !== 'string' || body.key !== beklenen) {
    Utilities.sleep(1500); // deneme-yanılmayı yavaşlatır
    return guvenlikJson_({ ok: false, error: 'unauthorized' });
  }

  var action = body.action;
  delete body.key;
  delete body.action;

  if (action === 'load') {
    return _doGetOrig({ parameter: { action: 'load' }, parameters: { action: ['load'] } });
  }
  if (action === 'save') {
    var contents = JSON.stringify(body);
    return _doPostOrig({
      postData: { contents: contents, type: 'text/plain', length: contents.length, name: 'postData' },
      parameter: {}, parameters: {}
    });
  }
  return guvenlikJson_({ ok: false, error: 'bad_request' });
}

function guvenlikJson_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
